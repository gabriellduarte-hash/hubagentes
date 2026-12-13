/**
 * Etapa 28: as partes da tarefa, com que IA cada uma vai trabalhar e o que espera a pessoa. O
 * cabeçalho da tarefa, o painel da direita e a barra de status leem daqui.
 *
 * A IA é uma previsão (Etapa 27): a da parte; senão a principal, ou outra conectada que combine
 * claramente mais (no automático). O hub decide de verdade ao começar cada etapa.
 * Etapa 29: o modo da tarefa entra na conta (no Manual, nada de escolha automática; no Assistido e
 * no Manual, a troca para outra IA pede permissão). D82: sem agentes; cada parte segue uma receita.
 */
import {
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
  tituloDaParte,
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
  /** Por que essa IA, quando o hub escolhe ("código", "a IA principal"). */
  motivo?: string | undefined;
}

export interface ParteDaTarefa extends PrevisaoDeIa {
  /** O id do bloco no fluxo. */
  no: string;
  titulo: string;
  /** A receita (o tipo de trabalho) da parte. */
  receita: string;
  autonomia: Autonomia;
}

export function conectadasDe(ia: EstadoDaIa): Provedor[] {
  return (Object.keys(ia.conexoes) as Provedor[]).filter((p) => ia.conexoes[p]);
}

/** Com que IA uma parte deve ir, pelo que o hub faria agora (a mesma ordem do servidor). */
export function iaPrevista(
  motorDaParte: Motor | undefined,
  receita: string,
  caderno: Caderno,
  ia: EstadoDaIa,
  modo: ModoDaTarefa = "automatico",
): PrevisaoDeIa {
  const proprio = motorDaParte;
  if (proprio && ia.conexoes[proprio.provedor]) return { ia: nomeCurto(proprio.provedor), provedor: proprio.provedor };
  const principal = caderno.motor_padrao;
  const ligada = principal && ia.conexoes[principal.provedor] ? principal.provedor : undefined;
  if (ia.modo !== "hub") {
    // Só no navegador: a IA da parte tem que estar conectada aqui; o hub não escolhe.
    if (proprio) return { ia: `${nomeCurto(proprio.provedor)} (desconectada)`, provedor: proprio.provedor };
    return ligada ? { ia: nomeCurto(ligada), provedor: ligada } : { ia: "à mão" };
  }
  const nec = necessidadesDaEtapa(catalogo.get(receita));
  const conectadas = conectadasDe(ia);
  const com = (e: EscolhaDeIa, permissao = e.permissao): PrevisaoDeIa => ({
    ia: `${nomeCurto(e.provedor)}${permissao ? " (pede permissão)" : ""}`,
    provedor: e.provedor,
    permissao,
    motivo: e.motivo,
  });
  if (!proprio && ligada) {
    if (modo === "manual" || politicaDe(caderno).escolha_ia !== "automatica") return { ia: nomeCurto(ligada), provedor: ligada, motivo: "a IA principal" };
    const e = escolherIa(nec, conectadas, { preferida: ligada, de: ligada, historico: ia.historico });
    return e ? com(e) : { ia: nomeCurto(ligada), provedor: ligada };
  }
  // A IA escolhida não está conectada (ou não há nenhuma): a conectada que mais combina.
  const e = escolherIa(nec, conectadas, { preferida: ligada, de: (proprio ?? principal)?.provedor, historico: ia.historico });
  if (!e) return { ia: "sem IA" };
  return com(e, e.permissao ?? (modo === "automatico" ? undefined : "modo"));
}

/** As partes do fluxo, na ordem em que aparecem no canvas, cada uma com a IA prevista. */
export function partesDaTarefa(tarefa: TarefaHud, caderno: Caderno, ia: EstadoDaIa): ParteDaTarefa[] {
  return tarefa.nos.flatMap((n) => {
    if (n.data.tipo !== "parte") return [];
    const receita = catalogo.get(n.data.receita);
    return [
      {
        no: n.id,
        titulo: tituloDaParte(n.data, receita),
        receita: n.data.receita,
        autonomia: autonomiaDe(tarefa, receita),
        ...iaPrevista(n.data.motor, n.data.receita, caderno, ia, tarefa.modo),
      },
    ];
  });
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
 * Etapa 30: os serviços que estas receitas usam (pelas ferramentas delas, os do Google pelo que a
 * receita faz) e a ajuda de outra receita, quando a política deixa pedir ajuda.
 */
export function servicosUsados(receitas: readonly ({ ferramentas: readonly string[] } | undefined)[], caderno?: Pick<Caderno, "politica">): Servico[] {
  const usados = new Set<Servico>();
  for (const receita of receitas) {
    for (const id of receita?.ferramentas ?? []) {
      const servico = servicoDaFerramenta(id);
      if (servico) usados.add(servico);
    }
    for (const g of servicosGoogleDoCargo(receita)) usados.add(g === "gmail" ? "email" : g);
  }
  const politica = politicaDe(caderno);
  if (receitas.length && politica.profundidade > 0 && politica.ajudas > 0) usados.add("colegas");
  return ORDEM_DOS_SERVICOS.filter((s) => usados.has(s));
}
