/**
 * Etapa 28: quem está na tarefa, com que IA cada um vai trabalhar e o que espera a pessoa. O
 * cabeçalho da tarefa, o painel da direita e a barra de status leem daqui.
 *
 * A IA é uma previsão (Etapa 27): a do bloco ou a do agente; senão a da equipe, ou outra conectada
 * que combine claramente mais (no automático). O hub decide de verdade ao começar cada etapa.
 */
import {
  type Agente,
  type Autonomia,
  autonomiaDe,
  type Caderno,
  daTarefa,
  escolherIa,
  necessidadesDaEtapa,
  politicaDe,
  type Provedor,
} from "@hubagentes/nucleo";
import { catalogo } from "../dados/catalogo";
import type { Falha, PedidoPermissao } from "../motores/conexoes";
import { nomeCurto } from "../motores/provedores";
import { aprovacoesPendentes, entradaPendente } from "./rodar";
import type { TarefaHud, VidaTarefa } from "./tipos";

export interface EstadoDaIa {
  modo: "navegador" | "hub";
  conexoes: Partial<Record<Provedor, unknown>>;
}

export interface MembroDaTarefa {
  agente: Agente;
  /** Os blocos do fluxo em que o agente aparece. */
  nos: string[];
  /** A IA prevista, para a tela: "Gemini", "à mão", "sem IA", "OpenAI (pede permissão)". */
  ia: string;
  provedor?: Provedor | undefined;
  /** A troca para essa IA espera a pessoa (dados saem do computador, ou cobra por uso). */
  permissao?: "dados" | "custo" | undefined;
  /** Por que essa IA, quando o hub escolhe ("código", "a IA da equipe"). */
  motivo?: string | undefined;
  autonomia: Autonomia;
}

export function conectadasDe(ia: EstadoDaIa): Provedor[] {
  return (Object.keys(ia.conexoes) as Provedor[]).filter((p) => ia.conexoes[p]);
}

/** Os agentes do fluxo, na ordem em que aparecem, cada um com a IA prevista. */
export function membrosDaTarefa(tarefa: TarefaHud, agentes: readonly Agente[], caderno: Caderno, ia: EstadoDaIa): MembroDaTarefa[] {
  const conectadas = conectadasDe(ia);
  const automatica = politicaDe(caderno).escolha_ia === "automatica";
  const equipe = caderno.motor_padrao && ia.conexoes[caderno.motor_padrao.provedor] ? caderno.motor_padrao.provedor : undefined;
  const porAgente = new Map<string, MembroDaTarefa>();
  for (const n of tarefa.nos) {
    if (n.data.tipo !== "agente") continue;
    const ja = porAgente.get(n.data.agente_id);
    if (ja) {
      ja.nos.push(n.id);
      continue;
    }
    const agenteId = n.data.agente_id;
    const agente = agentes.find((a) => a.id === agenteId);
    if (!agente) continue;
    const cargo = catalogo.get(agente.arquetipo);
    const proprio = n.data.motor ?? (agente.motor === "manual" ? undefined : agente.motor);
    const membro: MembroDaTarefa = { agente, nos: [n.id], ia: "sem IA", autonomia: autonomiaDe(agente, cargo) };
    if (agente.motor === "manual") membro.ia = "à mão";
    else if (proprio && ia.conexoes[proprio.provedor]) {
      membro.provedor = proprio.provedor;
      membro.ia = nomeCurto(proprio.provedor);
    } else if (ia.modo !== "hub") {
      const p = proprio?.provedor ?? equipe;
      membro.provedor = p;
      membro.ia = proprio ? `${nomeCurto(proprio.provedor)} (desconectada)` : p ? nomeCurto(p) : "à mão";
    } else {
      const nec = necessidadesDaEtapa(cargo);
      const escolhida =
        equipe && !proprio
          ? automatica
            ? escolherIa(nec, conectadas, { preferida: equipe, de: equipe })
            : { provedor: equipe, motivo: "a IA da equipe", permissao: undefined }
          : escolherIa(nec, conectadas, { preferida: equipe, de: proprio?.provedor });
      if (escolhida) {
        membro.provedor = escolhida.provedor;
        membro.permissao = escolhida.permissao;
        membro.motivo = escolhida.motivo;
        membro.ia = `${nomeCurto(escolhida.provedor)}${escolhida.permissao ? " (pede permissão)" : ""}`;
      }
    }
    porAgente.set(agente.id, membro);
  }
  return [...porAgente.values()];
}

/** O que espera a pessoa numa tarefa: material, aprovações, permissões de ferramenta e de troca de IA. */
export interface Pendencias {
  material: boolean;
  aprovacoes: string[];
  pedidos: PedidoPermissao[];
  trocas: Falha[];
  total: number;
}

export function pendenciasDaTarefa(
  tarefa: TarefaHud,
  vida: VidaTarefa | undefined,
  pedidos: Record<string, PedidoPermissao>,
  falhas: Record<string, Falha>,
): Pendencias {
  const material = !!vida && !!entradaPendente(vida, tarefa);
  const aprovacoes = vida ? aprovacoesPendentes(vida) : [];
  const lista = daTarefa(pedidos, tarefa.id);
  const trocas = daTarefa(falhas, tarefa.id).filter((f) => f.alternativa);
  return { material, aprovacoes, pedidos: lista, trocas, total: (material ? 1 : 0) + aprovacoes.length + lista.length + trocas.length };
}
