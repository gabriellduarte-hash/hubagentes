/**
 * Etapa 28: quem está na tarefa, com que IA cada um vai trabalhar e o que espera a pessoa. O
 * cabeçalho da tarefa, o painel da direita e a barra de status leem daqui.
 *
 * A IA é uma previsão (Etapa 27): a do bloco ou a do agente; senão a da equipe, ou outra conectada
 * que combine claramente mais (no automático). O hub decide de verdade ao começar cada etapa.
 * Etapa 29: o modo da tarefa entra na conta (no Manual, nada de escolha automática; no Assistido e
 * no Manual, a troca para outra IA pede permissão).
 */
import {
  type Agente,
  type Autonomia,
  autonomiaDe,
  type Caderno,
  daTarefa,
  escolherIa,
  type EscolhaDeIa,
  type ModoDaTarefa,
  type Motor,
  necessidadesDaEtapa,
  type PermissaoDeTroca,
  ORDEM_DOS_SERVICOS,
  politicaDe,
  type Provedor,
  type Servico,
  servicoDaFerramenta,
  servicosGoogleDoCargo,
  type HistoricoDasIas,
} from "@hubagentes/nucleo";
import { catalogo } from "../dados/catalogo";
import type { Falha, PedidoPermissao } from "../motores/conexoes";
import { nomeCurto } from "../motores/provedores";
import { aprovacoesPendentes, entradaPendente } from "./rodar";
import type { TarefaHud, VidaTarefa } from "./tipos";

export interface EstadoDaIa {
  modo: "navegador" | "hub";
  conexoes: Partial<Record<Provedor, unknown>>;
  /** Etapa 26: o histórico que o hub usa na escolha (o mesmo que ele mandou). */
  historico?: HistoricoDasIas | undefined;
}

export interface PrevisaoDeIa {
  /** Para a tela: "Gemini", "à mão", "sem IA", "OpenAI (pede permissão)". */
  ia: string;
  provedor?: Provedor | undefined;
  /** A troca para essa IA espera a pessoa (dados, custo, ou o modo da tarefa). */
  permissao?: PermissaoDeTroca | undefined;
  /** Por que essa IA, quando o hub escolhe ("código", "a IA da equipe"). */
  motivo?: string | undefined;
}

export interface MembroDaTarefa extends PrevisaoDeIa {
  agente: Agente;
  /** Os blocos do fluxo em que o agente aparece. */
  nos: string[];
  autonomia: Autonomia;
}

export function conectadasDe(ia: EstadoDaIa): Provedor[] {
  return (Object.keys(ia.conexoes) as Provedor[]).filter((p) => ia.conexoes[p]);
}

/** Com que IA uma etapa deve ir, pelo que o hub faria agora (a mesma ordem do servidor). */
export function iaPrevista(
  motorDoBloco: Motor | undefined,
  agente: Agente,
  caderno: Caderno,
  ia: EstadoDaIa,
  modo: ModoDaTarefa = "automatico",
): PrevisaoDeIa {
  if (agente.motor === "manual") return { ia: "à mão" };
  const proprio = motorDoBloco ?? agente.motor;
  if (proprio && ia.conexoes[proprio.provedor]) return { ia: nomeCurto(proprio.provedor), provedor: proprio.provedor };
  const daEquipe = caderno.motor_padrao;
  const equipe = daEquipe && ia.conexoes[daEquipe.provedor] ? daEquipe.provedor : undefined;
  if (ia.modo !== "hub") {
    // Só no navegador: a IA da etapa tem que estar conectada aqui; o hub não escolhe.
    if (proprio) return { ia: `${nomeCurto(proprio.provedor)} (desconectada)`, provedor: proprio.provedor };
    return equipe ? { ia: nomeCurto(equipe), provedor: equipe } : { ia: "à mão" };
  }
  const nec = necessidadesDaEtapa(catalogo.get(agente.arquetipo));
  const conectadas = conectadasDe(ia);
  const com = (e: EscolhaDeIa, permissao = e.permissao): PrevisaoDeIa => ({
    ia: `${nomeCurto(e.provedor)}${permissao ? " (pede permissão)" : ""}`,
    provedor: e.provedor,
    permissao,
    motivo: e.motivo,
  });
  if (!proprio && equipe) {
    if (modo === "manual" || politicaDe(caderno).escolha_ia !== "automatica") return { ia: nomeCurto(equipe), provedor: equipe, motivo: "a IA da equipe" };
    const e = escolherIa(nec, conectadas, { preferida: equipe, de: equipe, historico: ia.historico });
    return e ? com(e) : { ia: nomeCurto(equipe), provedor: equipe };
  }
  // A IA escolhida não está conectada (ou não há nenhuma): a conectada que mais combina.
  const e = escolherIa(nec, conectadas, { preferida: equipe, de: (proprio ?? daEquipe)?.provedor, historico: ia.historico });
  if (!e) return { ia: "sem IA" };
  return com(e, e.permissao ?? (modo === "automatico" ? undefined : "modo"));
}

/** Os agentes do fluxo, na ordem em que aparecem, cada um com a IA prevista (a do primeiro bloco). */
export function membrosDaTarefa(tarefa: TarefaHud, agentes: readonly Agente[], caderno: Caderno, ia: EstadoDaIa): MembroDaTarefa[] {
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
    porAgente.set(agente.id, {
      agente,
      nos: [n.id],
      autonomia: autonomiaDe(agente, catalogo.get(agente.arquetipo)),
      ...iaPrevista(n.data.motor, agente, caderno, ia, tarefa.modo),
    });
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

/** Os blocos do fluxo na ordem em que rodam (quem não depende de ninguém primeiro). */
export function ordemDoFluxo(tarefa: Pick<TarefaHud, "nos" | "ligacoes">): { id: string; antes: string[] }[] {
  const antes = new Map(tarefa.nos.map((n) => [n.id, [] as string[]]));
  for (const l of tarefa.ligacoes) antes.get(l.target)?.push(l.source);
  const pos = (id: string) => tarefa.nos.find((n) => n.id === id)?.position ?? { x: 0, y: 0 };
  const porPosicao = (a: string, b: string) => pos(a).y - pos(b).y || pos(a).x - pos(b).x;
  const feitos = new Set<string>();
  const ordem: { id: string; antes: string[] }[] = [];
  while (ordem.length < tarefa.nos.length) {
    const prontos = tarefa.nos
      .map((n) => n.id)
      .filter((id) => !feitos.has(id) && (antes.get(id) ?? []).every((a) => feitos.has(a) || !antes.has(a)))
      .sort(porPosicao);
    // Um ciclo (o validador já avisa): segue pela posição para não travar.
    const proximos = prontos.length ? prontos : tarefa.nos.map((n) => n.id).filter((id) => !feitos.has(id)).sort(porPosicao).slice(0, 1);
    for (const id of proximos) {
      feitos.add(id);
      ordem.push({ id, antes: antes.get(id) ?? [] });
    }
  }
  return ordem;
}

/**
 * Etapa 30: os serviços que estes cargos usam (pelas ferramentas deles, os do Google pelo que o
 * cargo faz) e a ajuda de colegas, quando a política deixa pedir ajuda.
 */
export function servicosUsados(cargos: readonly ({ ferramentas: readonly string[] } | undefined)[], caderno?: Pick<Caderno, "politica">): Servico[] {
  const usados = new Set<Servico>();
  for (const cargo of cargos) {
    for (const id of cargo?.ferramentas ?? []) {
      const servico = servicoDaFerramenta(id);
      if (servico) usados.add(servico);
    }
    for (const g of servicosGoogleDoCargo(cargo)) usados.add(g === "gmail" ? "email" : g);
  }
  const politica = politicaDe(caderno);
  if (cargos.length && politica.profundidade > 0 && politica.ajudas > 0) usados.add("colegas");
  return ORDEM_DOS_SERVICOS.filter((s) => usados.has(s));
}
