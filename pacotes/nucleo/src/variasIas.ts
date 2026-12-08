/**
 * Etapa 26: a mesma etapa em 2 ou 3 IAs, e o Hex escolhe a melhor (v0.4 §11.2, "execução paralela").
 *
 * Na tarefa, o bloco só ganha `varias_ias`. Quando a execução começa, o hub o troca por:
 * - uma versão por IA, em paralelo, cada uma com a IA presa (`motor`) e só com as ferramentas de
 *   ler e pesquisar: nada é salvo, editado ou enviado duas vezes;
 * - um bloco do Hex com o mesmo id do original, que recebe o material e as versões, escolhe uma e a
 *   entrega inteira. Quem vinha depois do bloco recebe a versão escolhida, como se nada mudasse.
 *
 * A primeira linha do Hex ("Escolhida: a versão de …, porque …") fica na conversa; a entrega que
 * segue adiante é só a versão.
 */
import type { Catalogo } from "./catalogo";
import { nomeDaIa } from "./colaboracao";
import { tarefaDoBloco } from "./equipe";
import type { Motor, NoAgente, Planta } from "./esquema";
import { REVISOR } from "./orquestracao";
import { CONJUNTOS_DE_FERRAMENTAS } from "./servicos";

/** O que uma versão não recebe: o conjunto "Só ler e pesquisar", o Google inteiro e a ajuda de colegas. */
export const FORA_NAS_VERSOES: readonly string[] = [...CONJUNTOS_DE_FERRAMENTAS.leitura.fora, "google__", "pedir_ajuda"];

/** Quantas IAs a mesma etapa pode ter. */
export const MAXIMO_DE_IAS_NA_ETAPA = 3;

/** As IAs de um bloco em várias IAs, sem repetir a mesma IA (no máximo três). */
export function iasDaEtapa(no: Pick<NoAgente, "varias_ias">): Motor[] {
  const vistas = new Set<string>();
  return (no.varias_ias ?? []).filter((m) => !vistas.has(m.provedor) && vistas.add(m.provedor)).slice(0, MAXIMO_DE_IAS_NA_ETAPA);
}

/** O que a versão lê, depois da tarefa de sempre. */
export function notaDaVersao(n: number, total: number): string {
  return [
    `Esta etapa roda em ${total} IAs ao mesmo tempo, e o Hex escolhe a melhor versão. Esta é a versão ${n}.`,
    "Aqui você só lê e pesquisa: não salve, não edite e não envie nada. Entregue o resultado completo no texto da resposta.",
  ].join(" ");
}

/** A tarefa do Hex no bloco que escolhe. */
export function tarefaDaEscolha(quem: string, tarefa: string, ias: readonly Motor[]): string {
  const lista = ias.map((m) => nomeDaIa(m.provedor));
  const resumo = tarefa.length > 300 ? `${tarefa.slice(0, 300)}…` : tarefa;
  return [
    `Escolha a melhor versão. ${ias.length} IAs (${lista.slice(0, -1).join(", ")} e ${lista.at(-1)}) fizeram a mesma etapa de ${quem}: "${resumo}".`,
    "As versões estão no material recebido, cada uma com a IA que a fez, junto com o material original.",
    "Compare pelo que o pedido precisa: correta (confira com o material original), completa e clara.",
    'Comece com uma linha só: "Escolhida: a versão de <IA>, porque <motivo curto>." Depois, entregue a versão escolhida inteira, como está.',
    "Não junte versões, não reescreva e não use APROVADO nem PRECISA DE AJUSTE aqui.",
  ].join("\n");
}

/** "Patch (Desenvolvedor), versão 2, com Codex": como a versão aparece para quem a recebe. */
export function origemDaVersao(origem: string, no: Pick<NoAgente, "versao_de" | "motor">): string {
  if (!no.versao_de) return origem;
  return `${origem}, versão ${no.versao_de.n}${no.motor ? `, com ${nomeDaIa(no.motor.provedor)}` : ""}`;
}

/**
 * Troca cada bloco em várias IAs pelas versões e pelo bloco que escolhe. Sem nenhum, a planta volta
 * igual. A planta de uma tarefa só traz os agentes que aparecem no fluxo: o Hex que escolhe vem da
 * equipe quando a tarefa não o usa.
 */
export function expandirVariasIas(planta: Planta, catalogo?: Catalogo, equipe: readonly Planta["agentes"][number][] = []): Planta {
  const marcados = planta.fluxo.nos.filter((n): n is NoAgente => n.tipo === "agente" && iasDaEtapa(n).length >= 2);
  if (!marcados.length) return planta;
  const hex = planta.agentes.find((a) => a.arquetipo === REVISOR) ?? equipe.find((a) => a.arquetipo === REVISOR);
  const agentes = hex && !planta.agentes.some((a) => a.id === hex.id) ? [...planta.agentes, hex] : planta.agentes;
  const usados = new Set(planta.fluxo.nos.map((n) => n.id));
  let nos = [...planta.fluxo.nos];
  let ligacoes = [...planta.fluxo.ligacoes];
  for (const n of marcados) {
    const agente = planta.agentes.find((a) => a.id === n.agente_id);
    const cargo = agente ? catalogo?.get(agente.arquetipo) : undefined;
    const ias = iasDaEtapa(n);
    const base = tarefaDoBloco(n, cargo);
    const fora = [...new Set([...(n.ferramentas_fora ?? []), ...FORA_NAS_VERSOES])];
    const versoes: NoAgente[] = ias.map((motor, i) => {
      let id = `${n.id}-v${i + 1}`;
      while (usados.has(id)) id = `${id}x`;
      usados.add(id);
      return {
        id,
        tipo: "agente",
        agente_id: n.agente_id,
        tarefa: `${base}\n\n${notaDaVersao(i + 1, ias.length)}`,
        motor,
        ferramentas_fora: fora,
        versao_de: { de: n.id, n: i + 1, total: ias.length },
      };
    });
    const quem = agente ? (cargo ? `${agente.nome} (${cargo.nome})` : agente.nome) : n.agente_id;
    const escolha: NoAgente = {
      id: n.id,
      tipo: "agente",
      agente_id: (hex ?? agente)?.id ?? n.agente_id,
      tarefa: tarefaDaEscolha(quem, base, ias),
      escolhe: true,
      ...(n.posicao ? { posicao: n.posicao } : {}),
    };
    // O que entrava no bloco entra em cada versão e também no Hex (para conferir com o original);
    // cada versão entra no Hex; o que saía do bloco sai do Hex, que ficou com o mesmo id.
    const entram = ligacoes.filter((l) => l.para === n.id).map((l) => l.de);
    ligacoes = [
      ...ligacoes,
      ...versoes.flatMap((v) => entram.map((de) => ({ de, para: v.id }))),
      ...versoes.map((v) => ({ de: v.id, para: n.id })),
    ];
    nos = nos.flatMap((x) => (x.id === n.id ? [...versoes, escolha] : [x]));
  }
  return { ...planta, agentes, fluxo: { nos, ligacoes } };
}

/**
 * A entrega do Hex no bloco que escolhe: a linha "Escolhida: …" (para a conversa) e a versão (o que
 * segue adiante). Sem a linha, tudo é a versão.
 */
export function separarEscolha(texto: string): { escolha?: string; versao: string } {
  const linhas = texto.trim().split("\n");
  const i = linhas.findIndex((l) => l.trim() !== "");
  const primeira = linhas[i]?.trim().replace(/^\*+|\*+$/g, "").trim() ?? "";
  if (!/^Escolhida:/i.test(primeira)) return { versao: texto.trim() };
  const versao = linhas
    .slice(i + 1)
    .join("\n")
    .replace(/^\s*-{3,}\s*\n/, "")
    .trim();
  return versao ? { escolha: primeira, versao } : { versao: texto.trim() };
}
