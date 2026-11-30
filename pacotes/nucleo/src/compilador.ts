/**
 * Compilador do fluxo: confere se o desenho do canvas faz sentido e calcula a ordem de execução.
 *
 * As mensagens são escritas para quem montou o fluxo, não para programador. Cada problema
 * traz o id do bloco ou do agente, para o HUD destacar o lugar certo no canvas.
 */
import type { Catalogo } from "./catalogo";
import type { Agente, No, Planta } from "./esquema";
import { verificarAgente } from "./montador";

export interface Problema {
  nivel: "erro" | "aviso";
  mensagem: string;
  no_id?: string;
  agente_id?: string;
}

export interface Ligacoes {
  antecessores: ReadonlyMap<string, readonly string[]>;
  sucessores: ReadonlyMap<string, readonly string[]>;
}

export interface Plano extends Ligacoes {
  /** Ordem topológica: todo bloco aparece depois de tudo de que ele depende. */
  ordem: string[];
}

export interface ResultadoValidacao {
  ok: boolean;
  problemas: Problema[];
  /** Só existe quando não há erro. */
  plano?: Plano;
}

/** Nome do bloco para mensagens: o rótulo, ou o nome do agente. */
export function nomeDoNo(no: No, planta: Planta): string {
  if (no.tipo === "agente") {
    return planta.agentes.find((a) => a.id === no.agente_id)?.nome ?? `agente "${no.agente_id}"`;
  }
  return no.rotulo;
}

/**
 * Antecessores e sucessores de cada bloco. Ignora em silêncio ligações inválidas
 * (bloco inexistente, laço em si mesmo, repetidas); quem as aponta é validarPlanta.
 */
export function mapearLigacoes(planta: Planta): Ligacoes {
  const ids = new Set(planta.fluxo.nos.map((n) => n.id));
  const antecessores = new Map<string, string[]>([...ids].map((id) => [id, []]));
  const sucessores = new Map<string, string[]>([...ids].map((id) => [id, []]));
  for (const { de, para } of planta.fluxo.ligacoes) {
    const saindo = sucessores.get(de);
    const chegando = antecessores.get(para);
    if (!saindo || !chegando || de === para || saindo.includes(para)) continue;
    saindo.push(para);
    chegando.push(de);
  }
  return { antecessores, sucessores };
}

/** Todos os blocos alcançáveis a partir de `id` (sem incluir ele mesmo). */
export function descendentes(id: string, sucessores: Ligacoes["sucessores"]): string[] {
  const vistos = new Set<string>();
  const fila = [...(sucessores.get(id) ?? [])];
  while (fila.length) {
    const atual = fila.shift()!;
    if (vistos.has(atual)) continue;
    vistos.add(atual);
    fila.push(...(sucessores.get(atual) ?? []));
  }
  return [...vistos];
}

/** Procura um caminho circular. Devolve o caminho (começando e terminando no mesmo bloco). */
function acharCiclo(ids: readonly string[], sucessores: Ligacoes["sucessores"]): string[] | undefined {
  const BRANCO = 0, CINZA = 1, PRETO = 2;
  const cor = new Map<string, number>();
  const caminho: string[] = [];

  const visitar = (id: string): string[] | undefined => {
    cor.set(id, CINZA);
    caminho.push(id);
    for (const s of sucessores.get(id) ?? []) {
      const c = cor.get(s) ?? BRANCO;
      if (c === CINZA) return [...caminho.slice(caminho.indexOf(s)), s];
      if (c === BRANCO) {
        const ciclo = visitar(s);
        if (ciclo) return ciclo;
      }
    }
    caminho.pop();
    cor.set(id, PRETO);
    return undefined;
  };

  for (const id of ids) {
    if ((cor.get(id) ?? BRANCO) === BRANCO) {
      const ciclo = visitar(id);
      if (ciclo) return ciclo;
    }
  }
  return undefined;
}

/**
 * Ordem topológica estável (algoritmo de Kahn): entre blocos prontos ao mesmo tempo,
 * vai primeiro o que aparece antes na lista do canvas. Assim a ordem é previsível.
 */
function ordenar(ids: readonly string[], ligacoes: Ligacoes): string[] {
  const posicao = new Map(ids.map((id, i) => [id, i]));
  const grau = new Map(ids.map((id) => [id, ligacoes.antecessores.get(id)?.length ?? 0]));
  const prontos = ids.filter((id) => grau.get(id) === 0);
  const ordem: string[] = [];
  while (prontos.length) {
    prontos.sort((a, b) => (posicao.get(a) ?? 0) - (posicao.get(b) ?? 0));
    const id = prontos.shift()!;
    ordem.push(id);
    for (const s of ligacoes.sucessores.get(id) ?? []) {
      const restante = (grau.get(s) ?? 0) - 1;
      grau.set(s, restante);
      if (restante === 0) prontos.push(s);
    }
  }
  return ordem;
}

export function validarPlanta(planta: Planta, catalogo: Catalogo): ResultadoValidacao {
  const problemas: Problema[] = [];
  const erro = (mensagem: string, ref: Omit<Problema, "nivel" | "mensagem"> = {}) =>
    problemas.push({ nivel: "erro", mensagem, ...ref });
  const aviso = (mensagem: string, ref: Omit<Problema, "nivel" | "mensagem"> = {}) =>
    problemas.push({ nivel: "aviso", mensagem, ...ref });

  // 1. Equipe
  const agentes = new Map<string, Agente>();
  for (const agente of planta.agentes) {
    const ref = { agente_id: agente.id };
    if (agentes.has(agente.id)) {
      erro(`Dois agentes usam o id "${agente.id}".`, ref);
      continue;
    }
    agentes.set(agente.id, agente);
    const arquetipo = catalogo.get(agente.arquetipo);
    if (!arquetipo) {
      erro(`${agente.nome} usa o cargo "${agente.arquetipo}", que não existe no catálogo.`, ref);
      continue;
    }
    // Pergunta sem resposta não trava a execução (D17): o agente trabalha com o padrão do
    // cargo, e o aviso continua lembrando de responder para o trabalho ficar com a cara da empresa.
    for (const pendencia of verificarAgente(arquetipo, agente)) aviso(`${agente.nome}: ${pendencia}.`, ref);
  }

  // 2. Blocos
  const nos = new Map<string, No>();
  for (const no of planta.fluxo.nos) {
    if (nos.has(no.id)) {
      erro(`Dois blocos usam o id "${no.id}".`, { no_id: no.id });
      continue;
    }
    nos.set(no.id, no);
    if (no.tipo === "agente" && !agentes.has(no.agente_id)) {
      erro(`Um bloco usa o agente "${no.agente_id}", que não está na equipe.`, { no_id: no.id });
    }
  }
  const nome = (id: string) => {
    const no = nos.get(id);
    return no ? nomeDoNo(no, planta) : id;
  };

  // 3. Ligações
  const vistas = new Set<string>();
  for (const { de, para } of planta.fluxo.ligacoes) {
    if (!nos.has(de) || !nos.has(para)) {
      erro(`Há uma ligação com um bloco que não existe (${de} → ${para}).`);
      continue;
    }
    if (de === para) {
      erro(`"${nome(de)}" está ligado a si mesmo.`, { no_id: de });
      continue;
    }
    const chave = `${de}\u0000${para}`;
    if (vistas.has(chave)) {
      aviso(`A ligação "${nome(de)}" → "${nome(para)}" aparece duas vezes; uma foi ignorada.`, { no_id: de });
    }
    vistas.add(chave);
  }
  const ligacoes = mapearLigacoes(planta);

  // 4. Regras de cada tipo de bloco
  if (![...nos.values()].some((n) => n.tipo === "agente")) erro("Coloque pelo menos um agente no fluxo.");

  for (const no of nos.values()) {
    const chegam = ligacoes.antecessores.get(no.id) ?? [];
    const saem = ligacoes.sucessores.get(no.id) ?? [];
    const n = nome(no.id);
    const ref = { no_id: no.id };
    switch (no.tipo) {
      case "entrada":
        if (chegam.length) erro(`A entrada "${n}" não pode receber ligações: ela é o começo do fluxo.`, ref);
        if (!saem.length) aviso(`A entrada "${n}" não está ligada a nenhum agente.`, ref);
        break;
      case "agente":
        if (!saem.length) aviso(`O resultado de ${n} não vai para lugar nenhum. Ligue a uma saída ou a outro agente.`, ref);
        break;
      case "aprovacao": {
        const [origem] = chegam;
        if (chegam.length !== 1 || origem === undefined) {
          erro(`A aprovação "${n}" precisa receber exatamente um agente (hoje recebe ${chegam.length}).`, ref);
        } else if (nos.get(origem)?.tipo !== "agente") {
          erro(`A aprovação "${n}" precisa vir logo depois de um agente.`, ref);
        }
        if (!saem.length) aviso(`O que for aprovado em "${n}" não vai para lugar nenhum. Ligue a uma saída.`, ref);
        break;
      }
      case "saida":
        if (saem.length) erro(`A saída "${n}" não pode levar a outro bloco: ela é o fim do fluxo.`, ref);
        if (!chegam.length) erro(`A saída "${n}" não recebe nada.`, ref);
        break;
    }
  }

  // 5. Círculos
  const ids = [...nos.keys()];
  const ciclo = acharCiclo(ids, ligacoes.sucessores);
  if (ciclo) {
    erro(
      `O fluxo anda em círculo: ${ciclo.map(nome).join(" → ")}. Um bloco não pode depender do próprio resultado.`,
      ciclo[0] === undefined ? {} : { no_id: ciclo[0] },
    );
  }

  const ok = !problemas.some((p) => p.nivel === "erro");
  return ok
    ? { ok, problemas, plano: { ordem: ordenar(ids, ligacoes), ...ligacoes } }
    : { ok, problemas };
}
