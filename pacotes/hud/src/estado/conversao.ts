/**
 * Ponte entre a Planta do núcleo e o canvas do React Flow, e regras de edição do canvas.
 * Funções puras: fáceis de testar sem navegador.
 */
import {
  type Caderno,
  type Fluxo,
  mapearLigacoes,
  type No,
  type Planta,
  PORTA_DE_ENTRADA,
  type Tarefa,
} from "@hubagentes/nucleo";
import type { XYPosition } from "@xyflow/react";
import type { DadosDe, LigacaoCanvas, NoCanvas, Rascunho, TarefaHud, TipoNo } from "./tipos";

export const LARGURA_COLUNA = 320;
export const ALTURA_LINHA = 170;

export const ligacaoCanvas = (de: string, para: string): LigacaoCanvas => ({
  id: `${de}->${para}`,
  source: de,
  target: para,
});

export const cadernoVazio = (): Caderno => ({
  empresa: "",
  sobre: "",
  pontos_chave: [],
  regras: [],
  glossario: [],
  documentos: [],
  tom: {},
  respostas: {},
});

/**
 * Posições para blocos que vieram sem posição (ex.: planta escrita à mão).
 * Coluna = distância do começo do fluxo; linha = ordem dentro da coluna.
 */
export function posicoesAutomaticas(planta: Planta): Map<string, XYPosition> {
  const { antecessores } = mapearLigacoes(planta);
  const coluna = new Map<string, number>();
  const calcular = (id: string, visitando: Set<string>): number => {
    const conhecida = coluna.get(id);
    if (conhecida !== undefined) return conhecida;
    if (visitando.has(id)) return 0; // círculo: o validador acusa; aqui só evitamos laço infinito
    visitando.add(id);
    const antes = antecessores.get(id) ?? [];
    const valor = antes.length ? Math.max(...antes.map((a) => calcular(a, visitando) + 1)) : 0;
    visitando.delete(id);
    coluna.set(id, valor);
    return valor;
  };
  const linhas = new Map<number, number>();
  const posicoes = new Map<string, XYPosition>();
  for (const no of planta.fluxo.nos) {
    const c = calcular(no.id, new Set());
    const l = linhas.get(c) ?? 0;
    linhas.set(c, l + 1);
    posicoes.set(no.id, { x: c * LARGURA_COLUNA, y: l * ALTURA_LINHA });
  }
  return posicoes;
}

export function dePlanta(planta: Planta): Rascunho {
  const automaticas = posicoesAutomaticas(planta);
  const vistas = new Set<string>();
  return {
    nome: planta.nome,
    caderno: structuredClone(planta.caderno),
    nos: planta.fluxo.nos.map((no) => {
      const { id, posicao, ...dados } = no;
      return {
        id,
        type: no.tipo,
        // Cópias: mexer no rascunho não muda a planta de onde ele veio.
        position: { ...(posicao ?? automaticas.get(id) ?? { x: 0, y: 0 }) },
        data: structuredClone(dados),
      } as NoCanvas;
    }),
    ligacoes: planta.fluxo.ligacoes.flatMap(({ de, para }) => {
      const id = `${de}->${para}`;
      if (vistas.has(id)) return [];
      vistas.add(id);
      return [ligacaoCanvas(de, para)];
    }),
  };
}

/** Converte o rascunho em Planta. Não valida: campos vazios continuam vazios. */
export function paraPlanta(r: Rascunho): Planta {
  return {
    versao: 2,
    nome: r.nome,
    caderno: r.caderno,
    fluxo: {
      nos: r.nos.map(
        (n) => ({ id: n.id, ...n.data, posicao: { x: Math.round(n.position.x), y: Math.round(n.position.y) } }) as No,
      ),
      ligacoes: r.ligacoes.map((l) => ({ de: l.source, para: l.target })),
    },
  };
}

/** Fluxo do núcleo → nós e ligações do canvas (posições automáticas quando faltarem). */
export function fluxoParaCanvas(fluxo: Fluxo): Pick<Rascunho, "nos" | "ligacoes"> {
  const { nos, ligacoes } = dePlanta({ versao: 2, nome: "-", caderno: cadernoVazio(), fluxo });
  return { nos, ligacoes };
}

/** A tarefa vista como rascunho de Planta: caderno global + fluxo. */
export function rascunhoDaTarefa(tarefa: TarefaHud, caderno: Caderno): Rascunho {
  return {
    nome: tarefa.nome,
    caderno,
    nos: tarefa.nos,
    ligacoes: tarefa.ligacoes,
  };
}

/** Tarefa do HUD → Tarefa do núcleo (para exportar). */
export function tarefaParaExportar(t: TarefaHud): Tarefa {
  const { fluxo } = paraPlanta({ nome: t.nome, caderno: cadernoVazio(), nos: t.nos, ligacoes: t.ligacoes });
  return {
    id: t.id,
    nome: t.nome,
    descricao: t.descricao,
    ...(t.modelo ? { modelo: t.modelo } : {}),
    agendamento: t.agendamento,
    fuso: t.fuso,
    ativa: t.ativa,
    criada_em: t.criada_em,
    fluxo,
    ...(t.envio_aprovado?.para.length ? { envio_aprovado: t.envio_aprovado } : {}),
    ...(t.projeto ? { projeto: t.projeto } : {}),
    ...(t.peso && t.peso !== 1 ? { peso: t.peso } : {}),
    ...(t.modo && t.modo !== "automatico" ? { modo: t.modo } : {}),
    ...(t.servicos && Object.keys(t.servicos).length ? { servicos: t.servicos } : {}),
    ...(t.autonomia ? { autonomia: t.autonomia } : {}),
    ...(t.ao_perder && t.ao_perder !== "rodar" ? { ao_perder: t.ao_perder } : {}),
    ...(t.se_ocupada && t.se_ocupada !== "pular" ? { se_ocupada: t.se_ocupada } : {}),
    ...(t.plano ? { plano: t.plano } : {}),
  };
}

/** Tarefa do núcleo → Tarefa do HUD. */
export function tarefaDoEspaco(t: Tarefa): TarefaHud {
  return { ...t, ...fluxoParaCanvas(t.fluxo) };
}

/** "Ana Júlia" → "ana-julia". Serve de id legível. */
export function paraIdentificador(texto: string, reserva = "item"): string {
  const base = texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return base || reserva;
}

/** Primeiro id livre: "ana", "ana-2", "ana-3"... */
export function idLivre(base: string, existentes: Iterable<string>): string {
  const usados = new Set(existentes);
  if (!usados.has(base)) return base;
  for (let n = 2; ; n++) if (!usados.has(`${base}-${n}`)) return `${base}-${n}`;
}

export const BLOCO_PADRAO: { [T in TipoNo]: DadosDe<T> } = {
  entrada: { tipo: "entrada", rotulo: "Material de entrada" },
  // D82: uma parte nova começa com a receita geral; a pessoa escreve o que fazer.
  parte: { tipo: "parte", receita: PORTA_DE_ENTRADA, titulo: "Nova parte", instrucoes: "" },
  aprovacao: { tipo: "aprovacao", rotulo: "Revisar" },
  saida: { tipo: "saida", rotulo: "Resultado", formato: "texto" },
};

export const NOME_DO_TIPO: Record<TipoNo, string> = {
  entrada: "entrada",
  parte: "parte",
  aprovacao: "aprovação",
  saida: "saída",
};

/** `para` é alcançável a partir de `de`? */
function alcanca(ligacoes: readonly LigacaoCanvas[], de: string, para: string): boolean {
  const fila = [de];
  const vistos = new Set<string>();
  while (fila.length) {
    const atual = fila.shift()!;
    if (atual === para) return true;
    if (vistos.has(atual)) continue;
    vistos.add(atual);
    for (const l of ligacoes) if (l.source === atual) fila.push(l.target);
  }
  return false;
}

/**
 * Pode ligar `de` → `para`? Devolve o motivo quando não pode, ou null quando pode.
 * São as mesmas regras do validador do núcleo, aplicadas na hora de arrastar a ligação.
 */
export function motivoParaNaoLigar(r: Pick<Rascunho, "nos" | "ligacoes">, de: string, para: string): string | null {
  const origem = r.nos.find((n) => n.id === de);
  const destino = r.nos.find((n) => n.id === para);
  if (!origem || !destino) return "Bloco não encontrado.";
  if (de === para) return "Um bloco não se liga a si mesmo.";
  if (destino.data.tipo === "entrada") return "A entrada é o começo do fluxo: não recebe ligações.";
  if (origem.data.tipo === "saida") return "A saída é o fim do fluxo: não leva a outro bloco.";
  if (r.ligacoes.some((l) => l.source === de && l.target === para)) return "Essa ligação já existe.";
  if (destino.data.tipo === "aprovacao") {
    if (origem.data.tipo !== "parte") return "A aprovação vem logo depois de uma parte.";
    if (r.ligacoes.some((l) => l.target === para)) return "Cada aprovação revisa uma parte só.";
  }
  if (alcanca(r.ligacoes, para, de)) return "Essa ligação faria o fluxo andar em círculo.";
  return null;
}
