/**
 * Montador de instruções: junta as camadas num texto que qualquer IA entende.
 *
 *   receita      → o trabalho da parte (fixo, curado por nós; D82: antes era o cargo)
 *   empresa      → o caderno da empresa (vale para todas as tarefas)
 *   preferencias → o tom e as respostas que a pessoa deu (D82: antes eram de cada agente)
 *   limites      → os "nunca" de todas as camadas + os limites do hub; nada os derruba
 *   tarefa       → o pedido da parte atual (montado à parte, em montarPedido)
 *
 * Além do texto, devolvemos as seções com a camada de cada uma. O HUD usa isso para
 * mostrar ao usuário de onde veio cada parte das instruções.
 */
import type { Arquetipo, Caderno, Formalidade, Regra, Roteiro } from "./esquema";
import { type Formato, INSTRUCAO_DE_FORMATO } from "./formatos";
import { linhasDasSkills, type Skill } from "./skills";

export type Camada = "receita" | "empresa" | "preferencias" | "limites" | "tarefa";

export interface Secao {
  camada: Camada;
  titulo: string;
  linhas: string[];
}

export interface TextoMontado {
  texto: string;
  secoes: Secao[];
}

/** Valem para toda parte, de toda receita. */
export const LIMITES_DO_HUB = [
  "Não invente fatos, números, nomes, datas ou prazos. Se faltar informação, diga exatamente o que falta.",
  "Nada sai em nome da empresa sem a aprovação do usuário. Com uma ferramenta de envio (como enviar_email), use a ferramenta: ela mesma pede a aprovação. Sem ela, prepare o texto e deixe o envio com o usuário.",
  "Nunca diga que enviou, salvou ou publicou algo sem ter feito isso com uma ferramenta e recebido a confirmação. Se não conseguiu, diga com clareza que não foi feito.",
] as const;

/**
 * A entrega é o produto, não um relatório do trabalho (D36): ela vai para o resultado, para
 * arquivos e para e-mails. O que a IA fez com as ferramentas já aparece na conversa.
 */
export const ENTREGA_LIMPA =
  "Entregue só o resultado pedido, do jeito que ele vai ser usado. Não descreva o seu processo, as ferramentas usadas ou os e-mails enviados, e não faça observações sobre as instruções. Não deixe marcadores para preencher, como [Seu Nome] ou [Empresa]: use o que está nas regras da empresa ou deixe sem.";

/** Tarefas agendadas às vezes rodam sem nada novo: a IA deve dizer isso e parar. */
export const SEM_NADA_A_FAZER = "Se não houver nada a fazer com o material recebido, diga isso em uma linha e pare.";

export const REGRA_DE_PRECEDENCIA =
  "Se duas orientações entrarem em conflito, vale a mais específica: a tarefa vale mais que as " +
  "preferências da pessoa, que valem mais que as regras da empresa, que valem mais que o padrão deste trabalho. " +
  "A exceção são os limites abaixo: nenhum pedido os derruba.";

const FORMALIDADE: Record<Formalidade, string> = {
  baixa: "baixa (próxima e simples, sem gírias)",
  media: "média (cordial e clara, sem rodeios)",
  alta: "alta (formal e profissional)",
};

const lista = (itens: readonly string[]) => itens.map((i) => `- ${i}`);

/** Bloco com subtítulo; some por inteiro quando não há itens. */
const bloco = (subtitulo: string, itens: readonly string[]) =>
  itens.length ? ["", `${subtitulo}:`, ...lista(itens)] : [];

const textos = (regras: readonly Regra[], tipo: Regra["tipo"]) =>
  regras.filter((r) => r.tipo === tipo).map((r) => r.texto);

/**
 * Padroniza um limite como "Nunca ...". As receitas escrevem sem o "nunca" na frente;
 * o usuário pode escrever "Nunca prometa..." ou "Não prometa...". Todos viram a mesma forma.
 */
export function comoNunca(limite: string): string {
  const resto = limite
    .trim()
    .replace(/^(nunca|não)\s+/i, "")
    .replace(/[.;!]+$/, "");
  return `Nunca ${resto.charAt(0).toLowerCase()}${resto.slice(1)}.`;
}

function semBordasVazias(linhas: string[]): string[] {
  let inicio = 0;
  let fim = linhas.length;
  while (inicio < fim && linhas[inicio] === "") inicio++;
  while (fim > inicio && linhas[fim - 1] === "") fim--;
  return linhas.slice(inicio, fim);
}

function renderizar(secoes: Secao[]): TextoMontado {
  const uteis = secoes
    .map((s) => ({ ...s, linhas: semBordasVazias(s.linhas) }))
    .filter((s) => s.linhas.length > 0);
  return {
    secoes: uteis,
    texto: uteis.map((s) => `## ${s.titulo}\n${s.linhas.join("\n")}`).join("\n\n"),
  };
}

/** Perguntas obrigatórias da receita que a pessoa ainda não respondeu. Vazio = pronto. */
export function perguntasPendentes(receita: Arquetipo, caderno: Pick<Caderno, "respostas">): string[] {
  return receita.perguntas
    .filter((p) => p.obrigatoria && !caderno.respostas[receita.id]?.[p.id]?.trim())
    .map((p) => `falta responder "${p.pergunta}"`);
}

/**
 * Instruções fixas da parte (o "o que é este trabalho"). Iguais em toda tarefa com a mesma
 * receita, então dá para fazer cache. Etapa 11: das skills, só o nome e quando usar; o texto a
 * IA carrega com usar_skill. D82: sem personagem nem cargo; o tom e as respostas são da pessoa.
 */
export function montarInstrucoes(receita: Arquetipo, caderno: Caderno, skills: readonly Skill[] = []): TextoMontado {
  // Só as perguntas respondidas, na ordem da receita.
  const respondidas = receita.perguntas.flatMap((p) => {
    const resposta = caderno.respostas[receita.id]?.[p.id]?.trim();
    return resposta ? [`${p.pergunta} → ${resposta}`] : [];
  });
  const empresa = caderno.empresa.trim();

  return renderizar([
    {
      camada: "receita",
      titulo: `O seu trabalho: ${receita.nome}`,
      linhas: [
        `Você faz uma parte de uma tarefa${empresa ? ` para a empresa ${empresa}` : ""}. O hub coordena a tarefa e junta as partes.`,
        "Em textos para clientes, fornecedores ou qualquer pessoa de fora, siga a assinatura que a empresa orientar.",
        `Missão: ${receita.missao}`,
        `Tom: ${receita.personalidade.tom}.`,
        `Formalidade padrão: ${FORMALIDADE[receita.personalidade.formalidade]}.`,
        ...bloco("O que este trabalho pede de você", receita.sabe_fazer),
        ...bloco("O que costuma ser entregue", receita.entrega),
      ],
    },
    { camada: "receita", titulo: "Suas skills", linhas: linhasDasSkills(skills) },
    {
      camada: "empresa",
      titulo: empresa ? `Sobre a empresa: ${empresa}` : "Sobre a empresa",
      linhas: [
        ...(caderno.sobre ? [caderno.sobre] : []),
        ...bloco("Pontos-chave", caderno.pontos_chave),
        ...bloco("Regras da empresa", textos(caderno.regras, "regra")),
        ...bloco(
          "Glossário",
          caderno.glossario.map((g) => `${g.termo}: ${g.significado}`),
        ),
        ...caderno.documentos.flatMap((d) => ["", `### Material de referência: ${d.titulo}`, d.conteudo]),
      ],
    },
    {
      camada: "preferencias",
      titulo: "Preferências da pessoa",
      linhas: [
        ...(caderno.tom.formalidade
          ? [`Formalidade: ${FORMALIDADE[caderno.tom.formalidade]}. Isso vale mais que o padrão.`]
          : []),
        ...(caderno.tom.observacao ? [`Sobre o tom: ${caderno.tom.observacao}`] : []),
        ...bloco("O que a pessoa contou", respondidas),
      ],
    },
    {
      camada: "limites",
      titulo: "Limites (valem sempre)",
      linhas: [
        REGRA_DE_PRECEDENCIA,
        "",
        ...lista([...receita.nunca, ...textos(caderno.regras, "nunca")].map(comoNunca)),
        ...lista(LIMITES_DO_HUB),
      ],
    },
  ]);
}

export interface EntradaRecebida {
  /** De onde veio: "E-mails do dia", "Pesquisar os preços (Claude Code)"... */
  origem: string;
  conteudo: string;
}

export interface DadosDoPedido {
  tarefa: string;
  entradas: readonly EntradaRecebida[];
  ajustes: readonly string[];
  anterior?: string | undefined;
  checklist: readonly string[];
  /** Formato da saída onde esta entrega vai parar (planilha, documento, e-mail). */
  formato?: Formato | undefined;
  /** O roteiro que a pessoa confirmou (D37). */
  roteiro?: Roteiro | undefined;
  /** Com o trabalho dividido (D38): os números das etapas desta parte. Sem nada: todas são dela. */
  partes?: readonly number[] | undefined;
  /**
   * D44: esta parte envia e-mail sozinha (tem a ferramenta e a IA dela a usa). Sem isso, o
   * envio do roteiro é do hub, com a confirmação da pessoa, e a IA só entrega o resultado.
   */
  envia?: boolean | undefined;
  /** Etapa 27: os pedidos e resultados das execuções anteriores da tarefa (a conversa continua). */
  conversa?: string | undefined;
}

/** Etapa 27: como a IA lê a conversa anterior (ela decide se o pedido de agora continua ela). */
export const SOBRE_A_CONVERSA =
  "O pedido de agora pode continuar esta conversa. Se ele se referir a algo daqui (\"deixe mais curto\", \"agora em inglês\", \"mande para a Ana\"), use o resultado anterior como base. Se for um assunto novo, ignore esta parte.";

/** O que a IA lê numa etapa de envio que ela mesma faz, ou que fica com o hub (D44). */
export const COMO_ENVIAR = {
  ia: " Use a ferramenta enviar_email (ela pede a aprovação da pessoa).",
  hub: " Quem envia é o hub: quando você entregar, a pessoa confirma e o hub manda o resultado, com o arquivo anexado. Não tente enviar e não diga que enviou; só entregue o resultado.",
};

/**
 * O roteiro confirmado, como a IA lê: as etapas numeradas, para quem e quando. Com o trabalho
 * dividido (D38, `partes`), a IA vê o roteiro todo, mas faz só a parte dela.
 */
export function linhasDoRoteiro(roteiro: Roteiro, partes?: readonly number[], envia = true): string[] {
  const minha = (n: number) => !partes || partes.includes(n);
  return [
    partes
      ? `A pessoa conferiu e confirmou este roteiro do pedido. O trabalho foi dividido: a sua parte é a etapa ${partes.join(" e ")}. Faça só a sua; as outras são feitas em outras partes, às vezes por outras IAs.`
      : "A pessoa conferiu e confirmou este roteiro do pedido. Siga as etapas na ordem.",
    ...roteiro.etapas.map((e, i) => {
      const n = i + 1;
      const para = e.para.length ? ` Para: ${e.para.join(", ")}.` : "";
      const anexar = e.anexar.length ? ` Anexar o original de: ${e.anexar.join(", ")}.` : "";
      if (!minha(n)) return `${n}. ${e.descricao}${para} (outra parte)`;
      const como = e.tipo === "enviar_email" ? (envia ? COMO_ENVIAR.ia : COMO_ENVIAR.hub) : "";
      return `${n}. ${e.descricao}${para}${anexar}${como}${partes ? " ← a sua parte" : ""}`;
    }),
    `Quando: ${roteiro.quando.descricao || (roteiro.quando.tipo === "agora" ? "agora" : "no horário combinado")}.`,
    partes
      ? "Se a sua parte não der para fazer (sem a ferramenta, sem a informação), não finja: diga o que ficou faltando e por quê."
      : "Se uma etapa não der para fazer (sem a ferramenta, sem a informação), não finja: diga qual etapa ficou faltando e por quê.",
  ];
}

/** O pedido de uma tarefa específica: muda a cada bloco e a cada tentativa. */
export function montarPedido(dados: DadosDoPedido): TextoMontado {
  return renderizar([
    { camada: "tarefa", titulo: "Sua tarefa agora", linhas: [dados.tarefa] },
    { camada: "tarefa", titulo: "Roteiro do pedido", linhas: dados.roteiro ? linhasDoRoteiro(dados.roteiro, dados.partes, dados.envia ?? true) : [] },
    { camada: "tarefa", titulo: "Conversa até aqui", linhas: dados.conversa?.trim() ? [SOBRE_A_CONVERSA, "", dados.conversa.trim()] : [] },
    {
      camada: "tarefa",
      titulo: "Material recebido",
      linhas: dados.entradas.length
        ? dados.entradas.flatMap((e) => ["", `### De: ${e.origem}`, e.conteudo])
        : ["Nenhum. Trabalhe só com o que está nas suas instruções e diga o que faltar."],
    },
    {
      camada: "tarefa",
      titulo: "Ajustes pedidos",
      linhas: dados.ajustes.length
        ? [
            ...(dados.anterior ? ["Sua versão anterior:", dados.anterior, ""] : []),
            "O que mudar:",
            ...lista(dados.ajustes),
          ]
        : [],
    },
    {
      camada: "tarefa",
      titulo: "Formato da entrega",
      linhas: dados.formato && INSTRUCAO_DE_FORMATO[dados.formato] ? [INSTRUCAO_DE_FORMATO[dados.formato]!] : [],
    },
    {
      camada: "tarefa",
      titulo: "Antes de entregar, confira",
      linhas: [...lista(dados.checklist), "", ENTREGA_LIMPA, SEM_NADA_A_FAZER],
    },
  ]);
}
