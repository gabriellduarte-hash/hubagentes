/**
 * Os quatro tipos de bloco do canvas. Cada um tem uma etiqueta presa na borda de cima
 * (ENTRADA, PARTE...) e, quando há problema, um selo com a contagem no canto direito.
 */
import { type Problema, nomeDaIa, tituloDaParte } from "@hubagentes/nucleo";
import { Handle, type NodeProps, Position } from "@xyflow/react";
import { CircleX, TriangleExclamationPoint } from "lucide-react";
import type { ReactNode } from "react";
import { useDiagnostico } from "../estado/contexto";
import { problemasDoBloco } from "../estado/diagnostico";
import { tarefaAtual, useLoja } from "../estado/loja";
import type { NoCanvasDe } from "../estado/tipos";
import { catalogo, nomeDoTrabalho } from "../dados/catalogo";
import { IconeDaReceita } from "./IconeDaReceita";
import { corDaReceita, cx, FORMATOS } from "./util";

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

export function BlocoParte({ id, data, selected }: NodeProps<NoCanvasDe<"parte">>) {
  const problemas = problemasDoBloco(useDiagnostico(), id);
  // Enquanto a etapa deste bloco está em andamento, o ícone pulsa.
  const trabalhando = useLoja((s) => {
    const t = tarefaAtual(s);
    const execucao = t ? s.vidas[t.id]?.execucao : undefined;
    return execucao?.estado === "em_andamento" && execucao.passos[id]?.status === "em_andamento";
  });
  const receita = catalogo.get(data.receita);
  return (
    <Moldura tipo="parte" etiqueta="Parte" selecionado={selected} problemas={problemas} entrada saida estilo={corDaReceita(data.receita)}>
      <div className="bloco-parte-id">
        <span className="avatar">
          <IconeDaReceita receita={data.receita} tamanho={18} estado={trabalhando ? "trabalhando" : "parado"} />
        </span>
        <div>
          <strong>{tituloDaParte(data, receita)}</strong>
          <small>{nomeDoTrabalho(data.receita)}</small>
        </div>
      </div>
      <span className="bloco-ia" title={data.motor ? "A IA desta parte (escolhida no bloco)" : "Sem IA escolhida: o hub escolhe ao começar"}>
        {data.motor ? `${nomeDaIa(data.motor.provedor)} · ${data.motor.modelo}` : "IA: automática"}
      </span>
      {data.instrucoes.trim() && data.titulo?.trim() ? <p className="bloco-tarefa">{data.instrucoes}</p> : null}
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
  parte: BlocoParte,
  aprovacao: BlocoAprovacao,
  saida: BlocoSaida,
};
