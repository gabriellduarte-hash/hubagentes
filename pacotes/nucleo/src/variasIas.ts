/**
 * Etapa 26: a mesma parte em 2 ou 3 IAs, e uma revisão escolhe a melhor (v0.4 §11.2, "execução paralela").
 *
 * Na tarefa, o bloco só ganha `varias_ias`. Quando a execução começa, o hub o troca por:
 * - uma versão por IA, em paralelo, cada uma com a IA presa (`motor`) e só com as ferramentas de
 *   ler e pesquisar: nada é salvo, editado ou enviado duas vezes;
 * - uma parte de revisão com o mesmo id da original, que recebe o material e as versões, escolhe
 *   uma e a entrega inteira. Quem vinha depois recebe a versão escolhida, como se nada mudasse.
 *
 * A primeira linha da revisão ("Escolhida: a versão de …, porque …") fica na conversa; a entrega
 * que segue adiante é só a versão.
 */
import type { Catalogo } from "./catalogo";
import { nomeDaIa } from "./colaboracao";
import type { Motor, NoParte, Planta } from "./esquema";
import { REVISOR } from "./orquestracao";
import { instrucoesDaParte, tituloDaParte } from "./receitas";
import { CONJUNTOS_DE_FERRAMENTAS } from "./servicos";

/** O que uma versão não recebe: o conjunto "Só ler e pesquisar", o Google inteiro e a ajuda de outra IA. */
export const FORA_NAS_VERSOES: readonly string[] = [...CONJUNTOS_DE_FERRAMENTAS.leitura.fora, "google__", "pedir_ajuda"];

/** Quantas IAs a mesma etapa pode ter. */
export const MAXIMO_DE_IAS_NA_ETAPA = 3;

/** As IAs de um bloco em várias IAs, sem repetir a mesma IA (no máximo três). */
export function iasDaEtapa(no: Pick<NoParte, "varias_ias">): Motor[] {
  const vistas = new Set<string>();
  return (no.varias_ias ?? []).filter((m) => !vistas.has(m.provedor) && vistas.add(m.provedor)).slice(0, MAXIMO_DE_IAS_NA_ETAPA);
}

/** O que a versão lê, depois da tarefa de sempre. */
export function notaDaVersao(n: number, total: number): string {
  return [
    `Esta parte roda em ${total} IAs ao mesmo tempo, e uma revisão escolhe a melhor versão. Esta é a versão ${n}.`,
    "Aqui você só lê e pesquisa: não salve, não edite e não envie nada. Entregue o resultado completo no texto da resposta.",
  ].join(" ");
}

/** As instruções da revisão que escolhe. */
export function tarefaDaEscolha(quem: string, tarefa: string, ias: readonly Motor[]): string {
  const lista = ias.map((m) => nomeDaIa(m.provedor));
  const resumo = tarefa.length > 300 ? `${tarefa.slice(0, 300)}…` : tarefa;
  return [
    `Escolha a melhor versão. ${ias.length} IAs (${lista.slice(0, -1).join(", ")} e ${lista.at(-1)}) fizeram a mesma parte, "${quem}": "${resumo}".`,
    "As versões estão no material recebido, cada uma com a IA que a fez, junto com o material original.",
    "Compare pelo que o pedido precisa: correta (confira com o material original), completa e clara.",
    'Comece com uma linha só: "Escolhida: a versão de <IA>, porque <motivo curto>." Depois, entregue a versão escolhida inteira, como está.',
    "Não junte versões, não reescreva e não use APROVADO nem PRECISA DE AJUSTE aqui.",
  ].join("\n");
}

/** "Corrigir o teste, versão 2, com Codex": como a versão aparece para quem a recebe. */
export function origemDaVersao(origem: string, no: Pick<NoParte, "versao_de" | "motor">): string {
  if (!no.versao_de) return origem;
  return `${origem}, versão ${no.versao_de.n}${no.motor ? `, com ${nomeDaIa(no.motor.provedor)}` : ""}`;
}

/**
 * Troca cada parte em várias IAs pelas versões e pela revisão que escolhe. Sem nenhuma, a planta
 * volta igual.
 */
export function expandirVariasIas(planta: Planta, catalogo?: Catalogo): Planta {
  const marcados = planta.fluxo.nos.filter((n): n is NoParte => n.tipo === "parte" && iasDaEtapa(n).length >= 2);
  if (!marcados.length) return planta;
  const usados = new Set(planta.fluxo.nos.map((n) => n.id));
  let nos = [...planta.fluxo.nos];
  let ligacoes = [...planta.fluxo.ligacoes];
  for (const n of marcados) {
    const receita = catalogo?.get(n.receita);
    const ias = iasDaEtapa(n);
    const base = instrucoesDaParte(n, receita);
    const fora = [...new Set([...(n.ferramentas_fora ?? []), ...FORA_NAS_VERSOES])];
    const versoes: NoParte[] = ias.map((motor, i) => {
      let id = `${n.id}-v${i + 1}`;
      while (usados.has(id)) id = `${id}x`;
      usados.add(id);
      return {
        id,
        tipo: "parte",
        receita: n.receita,
        ...(n.titulo ? { titulo: n.titulo } : {}),
        instrucoes: `${base}\n\n${notaDaVersao(i + 1, ias.length)}`,
        motor,
        ferramentas_fora: fora,
        versao_de: { de: n.id, n: i + 1, total: ias.length },
      };
    });
    const escolha: NoParte = {
      id: n.id,
      tipo: "parte",
      receita: REVISOR,
      titulo: "Escolher a melhor versão",
      instrucoes: tarefaDaEscolha(tituloDaParte(n, receita), base, ias),
      escolhe: true,
      ...(n.posicao ? { posicao: n.posicao } : {}),
    };
    // O que entrava na parte entra em cada versão e também na revisão (para conferir com o
    // original); cada versão entra na revisão; o que saía da parte sai da revisão, que ficou com
    // o mesmo id.
    const entram = ligacoes.filter((l) => l.para === n.id).map((l) => l.de);
    ligacoes = [
      ...ligacoes,
      ...versoes.flatMap((v) => entram.map((de) => ({ de, para: v.id }))),
      ...versoes.map((v) => ({ de: v.id, para: n.id })),
    ];
    nos = nos.flatMap((x) => (x.id === n.id ? [...versoes, escolha] : [x]));
  }
  return { ...planta, fluxo: { nos, ligacoes } };
}

/**
 * A entrega da revisão que escolhe: a linha "Escolhida: …" (para a conversa) e a versão (o que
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
