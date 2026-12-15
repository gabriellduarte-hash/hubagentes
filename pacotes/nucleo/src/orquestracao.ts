/**
 * Orquestrador (D38, D82). O roteiro do pedido diz o que fazer, que receita segue cada etapa e
 * em que ordem; o hub decide o nível sozinho.
 *
 * - individual: uma parte faz tudo (um bloco só, como os pedidos diretos);
 * - dividido ("equipe" no código, de antes da D82): cada etapa vira uma parte, ligada às etapas
 *   de que depende. Etapas que não dependem uma da outra rodam ao mesmo tempo (até o limite da
 *   política), cada uma com a IA dela.
 *
 * Regras que valem sempre:
 * - envio por e-mail: a receita que tem a ferramenta enviar_email (a porta de entrada), a não ser
 *   que a de quem faz também tenha;
 * - revisão antes de sair (política, ligada por padrão): o que vai por e-mail passa antes pela
 *   revisão, que entrega só a versão final;
 * - cada etapa só depende de etapas anteriores (não tem como fazer ciclo).
 */
import type { Catalogo } from "./catalogo";
import type { EtapaDoRoteiro, Motor, Politica, Roteiro } from "./esquema";
import type { Formato } from "./formatos";
import type { EtapaModelo, Modelo } from "./modelos";
import { POLITICA_PADRAO } from "./politica";

/** A revisão pediu ajuste: o resultado não está pronto para sair (D53). */
export const pedeAjuste = (texto: string) => /^\s*\**\s*PRECISA DE AJUSTE/i.test(texto);

/** A linha que separa as notas da revisão da versão que já pode sair (Etapa 22). */
const MARCA_VERSAO = /^[\s>#*_]*VERS[ÃA]O QUE PODE SAIR[\s*_]*:?[\s*_]*/im;

/**
 * Etapa 22: quando pede ajuste, a revisão escreve as notas e, depois de "VERSÃO QUE PODE SAIR:", a
 * melhor versão que dá para enviar já (sem o que não foi confirmado). Devolve essa versão, ou
 * undefined se ela não deixou nenhuma.
 */
export function versaoPossivel(texto: string): string | undefined {
  const m = MARCA_VERSAO.exec(texto);
  if (!m) return undefined;
  const resto = texto.slice(m.index + m[0].length).trim();
  return resto || undefined;
}

/** As notas da revisão: o que falta, sem o "PRECISA DE AJUSTE:" do começo e sem a versão possível. */
export function notasDaRevisao(texto: string): string {
  const m = MARCA_VERSAO.exec(texto);
  const notas = m ? texto.slice(0, m.index) : texto;
  return notas
    .replace(/^\s*\**\s*PRECISA DE AJUSTE\s*\**\s*:?\s*\**/i, "")
    .trim();
}

/**
 * Etapa 22: o ajuste que a revisão manda a quem fez o trabalho. Sem pesquisa própria, a parte é
 * lembrada de pedir a quem pesquisa na web, para não inventar de novo.
 */
export function ajusteDaRevisao(notas: string, op: { pesquisa?: boolean; resposta?: string } = {}): string {
  return [
    "A revisão não liberou o trabalho e devolveu para você ajustar. O que ela apontou:",
    notas.trim(),
    op.resposta?.trim() ? `\nA pessoa respondeu: ${op.resposta.trim()}` : "",
    "",
    "Corrija o que der e entregue a versão completa de novo.",
    op.pesquisa
      ? "Para confirmar fatos de fora (nomes, modelos, preços, links), peça a quem pesquisa na web com a ferramenta pedir_ajuda, capacidade pesquisa.web."
      : "",
    "O que não conseguir confirmar, tire do material e diga numa linha no fim o que ficou de fora. Não invente.",
  ]
    .filter((l) => l !== "")
    .join("\n");
}

/** A receita que revisa o que sai do hub. */
export const REVISOR = "revisor-qualidade";
/** A receita de entrada: faz o que nenhuma outra foi escolhida para fazer. */
export const PORTA_DE_ENTRADA = "assistente-geral";

/** A receita que envia e-mail: a preferida, se tiver a ferramenta; senão a primeira que tem. */
export function quemEnvia(catalogo: Catalogo, preferido?: string): string | undefined {
  if (preferido && catalogo.get(preferido)?.ferramentas.includes("enviar_email")) return preferido;
  return [...catalogo.values()].find((c) => c.ferramentas.includes("enviar_email"))?.id;
}

export interface OpcoesDistribuir {
  catalogo: Catalogo;
  politica?: Politica | undefined;
  /** Etapa 39: o pedido, para saber se ele pede revisão (ou se o trabalho é um texto importante). */
  pedido?: string | undefined;
  /** A receita escolhida para todo o trabalho. Sem nada: a que a IA indicou em cada etapa. */
  escolhido?: string | undefined;
  /** No automático, a receita do que a IA não distribuiu (o palpite pelo pedido). Sem nada: a porta de entrada. */
  sugerido?: string | undefined;
}

/** A frase da revisão obrigatória, para o cartão e para a parte que revisa. */
export const DESCRICAO_DA_REVISAO = "Revisar o resultado antes de ele sair do hub";

const minusculoSemAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Etapa 39: os textos que valem a revisão de outra IA, e como a conversa chama cada um. */
const TEXTOS_IMPORTANTES: [RegExp, string][] = [
  [/\bcontratos?\b/, "um contrato"],
  [/\bpropostas?\b/, "uma proposta"],
  [/\bcomunicados?\b/, "um comunicado"],
  [/\bcartas?\b/, "uma carta"],
  [/\boficios?\b/, "um ofício"],
  [/\bpareceres?\b|\bparecer\b/, "um parecer"],
  [/\beditais\b|\bedital\b/, "um edital"],
  [/\bpeticao\b|\bpeticoes\b/, "uma petição"],
  [/\bnotificac(ao|oes)\b/, "uma notificação"],
  [/\bprocurac(ao|oes)\b/, "uma procuração"],
  [/\baditivos?\b/, "um aditivo"],
  [/\btermos? de\b/, "um termo"],
  [/\bpoliticas? de\b/, "uma política"],
  [/\bregulamentos?\b/, "um regulamento"],
  [/\bnota (oficial|a imprensa|de esclarecimento)\b/, "uma nota oficial"],
  [/\b(press )?releases?\b/, "um release"],
  [/\bdiscursos?\b/, "um discurso"],
];

/** Os verbos de quem escreve: o texto importante tem de ser o que a parte produz, não o que ela lê. */
const ESCREVER = /\b(escrev|redij|redig|redat|elabor|prepar|fac[ao]|faz|fazer|cri[ae]|criar|mont|ger[ae]|gerar|minut|rascunh|produz|esbo[cç]|draft)\w*/;

/**
 * Etapa 39 (§5.5): por que outra IA revisa este pedido, ou nada. Vale quando o pedido pede revisão
 * ("e revise", "peça uma revisão", "segunda opinião") ou, com `importantes`, quando o trabalho é
 * escrever um texto importante (contrato, proposta, comunicado…). "Sem revisão" desliga as duas.
 */
export function motivoDaRevisao(pedido: string, etapas: readonly EtapaDoRoteiro[] = [], importantes = true): string | undefined {
  const t = minusculoSemAcento(pedido);
  if (/\b(sem|nao precisa(?: de)?|dispens\w*|nao quero)\s+(?:de\s+|uma\s+|a\s+)?revis/.test(t)) return undefined;
  if (
    /\b(outra ia\b.{0,30}\brevis|revis\w*\b.{0,30}\boutra ia|segunda opiniao|com revisao|revisad[oa]s? (por|pel[ao])|pe[cç]a (uma |a )?revis|pedir (uma )?revis|quero (uma )?revis|precisa de revis|pass[ae]r? (por|pela) (uma )?revis)/.test(t) ||
    /(?:\be|\bdepois|\bentao|antes de \w+)\s+(revis[ae]\w*|confira)\b/.test(t)
  ) {
    return "o pedido pede revisão";
  }
  if (!importantes) return undefined;
  const trabalho = [t, ...etapas.filter((e) => e.tipo === "fazer").map((e) => minusculoSemAcento(e.descricao))];
  for (const texto of trabalho) {
    for (const [padrao, nome] of TEXTOS_IMPORTANTES) {
      const achado = padrao.exec(texto);
      if (!achado) continue;
      // O verbo de escrever logo antes ("escreva uma proposta comercial", "prepare o comunicado"), sem
      // outro produto no meio ("faça um resumo das propostas" é um resumo).
      const antes = texto.slice(Math.max(0, achado.index - 50), achado.index);
      const verbo = [...antes.matchAll(new RegExp(ESCREVER.source, "g"))].at(-1);
      if (verbo && !/\b(resumo|analise|lista|planilha|tabela|relatorio|comparac\w*|levantamento|grafico)\b/.test(antes.slice(verbo.index))) return `é ${nome}`;
    }
  }
  return undefined;
}

/**
 * Dá receita e ordem a cada etapa do roteiro e põe a revisão da política:
 * - fazer: a escolhida; no automático, a que a IA indicou; sem nenhuma, a porta de entrada;
 * - enviar_email: a receita que tem a ferramenta, a não ser que a de quem faz também tenha;
 * - depende_de: só etapas anteriores; sem nada, a anterior (a ordem em que a pessoa lê);
 * - com a política ligada, a revisão entra logo antes do primeiro envio;
 * - Etapa 39: quando o pedido pede revisão ou o trabalho é um texto importante, outra IA revisa.
 * Pode ser chamada de novo no mesmo roteiro: não duplica a revisão.
 */
export function distribuir(roteiro: Roteiro, op: OpcoesDistribuir): Roteiro {
  const politica = op.politica ?? POLITICA_PADRAO;
  const existe = (c: string | undefined) => (c && op.catalogo.get(c) ? c : undefined);
  const escolhido = existe(op.escolhido);
  const base = escolhido ?? existe(op.sugerido) ?? PORTA_DE_ENTRADA;

  // Trabalha com chaves internas (a posição original), para inserir a revisão sem perder as ligações.
  type Interna = EtapaDoRoteiro & { chave: number; deps: number[] };
  const lista: Interna[] = roteiro.etapas.map((e, i) => {
    const dono =
      e.tipo === "enviar_email"
        ? (quemEnvia(op.catalogo, escolhido ?? existe(e.receita)) ?? base)
        : e.tipo === "revisar"
          ? (existe(e.receita) ?? REVISOR)
          : escolhido ?? existe(e.receita) ?? base;
    const deps = e.depende_de ? [...new Set(e.depende_de.filter((n) => n >= 1 && n <= i))].map((n) => n - 1) : i > 0 ? [i - 1] : [];
    return { ...e, receita: dono, chave: i, deps };
  });

  const primeiroEnvio = lista.findIndex((e) => e.tipo === "enviar_email");
  // Já tem revisão antes do envio (pedida, ou a desta mesma função numa chamada anterior): não repete.
  const jaRevisado = (envio: Interna) => envio.deps.some((d) => lista.find((e) => e.chave === d)?.receita === REVISOR);
  if (politica.revisao_externa && primeiroEnvio >= 0 && op.catalogo.get(REVISOR)) {
    const envios = lista.filter((e) => e.tipo === "enviar_email" && !jaRevisado(e));
    if (envios.length) {
      const doEnvio = new Set(lista.filter((e) => e.tipo === "enviar_email").map((e) => e.chave));
      // D53: a revisão recebe TODO o trabalho (antes, só o que ia direto para o envio: se a última
      // etapa falhava, como um PDF que não saiu, a revisão nunca via o conteúdo). Os envios recebem a revisão.
      const deps = lista.filter((e) => e.tipo !== "enviar_email").map((e) => e.chave);
      const revisao: Interna = {
        tipo: "revisar",
        descricao: DESCRICAO_DA_REVISAO,
        para: [],
        anexar: [],
        receita: REVISOR,
        automatica: true,
        chave: -1,
        deps,
      };
      for (const e of envios) e.deps = [-1, ...e.deps.filter((d) => doEnvio.has(d))];
      // O trabalho vem antes, depois a revisão, depois os envios (assim ninguém depende de quem vem depois).
      const trabalho = lista.filter((e) => e.tipo !== "enviar_email");
      const todosEnvios = lista.filter((e) => e.tipo === "enviar_email");
      lista.splice(0, lista.length, ...trabalho, revisao, ...todosEnvios);
    }
  }

  // Etapa 39 (§5.5): outra IA revisa quando o pedido pede ou quando o trabalho é um texto importante.
  // Já tem revisão (a de antes do envio, ou uma pedida)? Ela passa a ir com outra IA. Senão, entra uma
  // depois do trabalho (e antes dos envios).
  const motivo = op.catalogo.get(REVISOR) ? motivoDaRevisao(op.pedido ?? "", roteiro.etapas, politica.revisao_importante) : undefined;
  if (motivo) {
    const revisoes = lista.filter((e) => e.tipo === "revisar");
    if (revisoes.length) for (const r of revisoes) r.outra_ia = true;
    else if (lista.length < 8) {
      const trabalho = lista.filter((e) => e.tipo !== "enviar_email");
      const envios = lista.filter((e) => e.tipo === "enviar_email");
      const revisao: Interna = {
        tipo: "revisar",
        descricao: `Outra IA revisa antes de entregar (${motivo})`,
        para: [],
        anexar: [],
        receita: REVISOR,
        automatica: true,
        outra_ia: true,
        chave: -2,
        deps: trabalho.map((e) => e.chave),
      };
      const doTrabalho = new Set(trabalho.map((e) => e.chave));
      for (const e of envios) e.deps = [-2, ...e.deps.filter((d) => !doTrabalho.has(d))];
      lista.splice(0, lista.length, ...trabalho, revisao, ...envios);
    }
  }

  const numero = new Map(lista.map((e, i) => [e.chave, i + 1]));
  const etapas = lista.slice(0, 8).map(({ chave: _c, deps, ...e }, i): EtapaDoRoteiro => ({
    ...e,
    depende_de: deps.map((d) => numero.get(d)!).filter((n) => n !== undefined && n <= i),
  }));
  return { ...roteiro, etapas };
}

/**
 * O roteiro para uma parte só, numa tarefa que já existe (D37): sem receitas, sem dependências e sem
 * a revisão automática (o fluxo da tarefa é o dela, não muda).
 */
export function roteiroIndividual(roteiro: Roteiro): Roteiro {
  return {
    ...roteiro,
    etapas: roteiro.etapas.filter((e) => !e.automatica).map(({ receita: _r, depende_de: _d, automatica: _a, ...e }) => e),
  };
}

/**
 * Uma parte faz tudo (individual) ou o trabalho é dividido em partes (equipe). Etapa 37: IAs
 * diferentes nas etapas ("use o Claude nos insights") também dividem, porque cada parte tem uma IA.
 */
export function nivelDoRoteiro(roteiro: Roteiro): "individual" | "equipe" {
  if (new Set(roteiro.etapas.map((e) => e.receita ?? "")).size > 1) return "equipe";
  const trabalho = roteiro.etapas.filter((e) => e.tipo !== "enviar_email");
  return new Set(trabalho.map((e) => (e.motor ? `${e.motor.provedor}/${e.motor.modelo}` : ""))).size > 1 ? "equipe" : "individual";
}

/** Etapa 37: a IA do plano inteiro, quando todas as etapas de trabalho têm a mesma ("use o Claude"). */
export function motorDoRoteiro(roteiro: Roteiro | undefined): Motor | undefined {
  const trabalho = (roteiro?.etapas ?? []).filter((e) => e.tipo !== "enviar_email");
  const primeiro = trabalho[0]?.motor;
  return primeiro && trabalho.every((e) => e.motor?.provedor === primeiro.provedor && e.motor.modelo === primeiro.modelo) ? primeiro : undefined;
}

/** A receita de quem faz o trabalho num roteiro individual (a primeira). */
export const receitaDoRoteiro = (roteiro: Roteiro): string | undefined => roteiro.etapas.find((e) => e.receita)?.receita;

/** Só o que a pessoa escreveu (sem o texto dos arquivos anexados). */
const textoDaPessoa = (pedido: string) => {
  const corte = pedido.search(/^### Arquivo( anexado)?:/m);
  return (corte >= 0 ? pedido.slice(0, corte) : pedido).trim();
};

/** A parte de cada etapa no trabalho dividido: r1, r2... (o número da etapa no roteiro). */
export const idDaEtapa = (numero: number) => `r${numero}`;

/**
 * Quais etapas do roteiro são deste bloco: no trabalho dividido, a do número dele; num bloco que
 * faz o pedido inteiro (individual, ou tarefa montada à mão), todas (undefined).
 */
export function partesDoNo(roteiro: Roteiro, noId: string): number[] | undefined {
  const m = /^r(\d+)$/.exec(noId);
  if (!m || nivelDoRoteiro(roteiro) !== "equipe") return undefined;
  const n = Number(m[1]);
  return n >= 1 && n <= roteiro.etapas.length ? [n] : undefined;
}

/** A instrução do bloco de cada etapa, com o que ela precisa saber para fazer só a sua parte. */
export function tarefaDaEtapa(e: EtapaDoRoteiro): string {
  if (e.tipo === "revisar") {
    return [
      `${e.descricao}: ele vai sair por e-mail. Confira com o material original (números, nomes, datas, endereços) e corrija o que precisar.`,
      "Entregue SÓ a versão final, pronta para enviar, sem a lista de correções e sem comentários seus.",
      'Se houver um problema que você não pode corrigir sozinho (um dado que não confere, um fato sem fonte, uma informação que falta), comece a resposta com "PRECISA DE AJUSTE:" e liste, curto: o que deve ser corrigido ou confirmado, e o que só a pessoa pode informar (ex.: links de compra, preços).',
      'Nesse caso, depois da lista, escreva uma linha "VERSÃO QUE PODE SAIR:" e, abaixo dela, a melhor versão que já pode ser enviada, sem o que não foi confirmado. Se nada puder sair, não escreva essa parte.',
    ].join(" ");
  }
  if (e.tipo === "enviar_email") {
    return [
      `${e.descricao}.`,
      e.para.length ? `Para: ${e.para.join(", ")}.` : "O endereço não veio no pedido: não invente; diga que falta.",
      e.anexar.length ? `Anexe o original de: ${e.anexar.join(", ")}.` : "",
      "Use a ferramenta enviar_email (ela pede a aprovação da pessoa). Mande o material recebido da etapa anterior como está: ele já foi feito e revisado. Escreva só o assunto, curto e pelo conteúdo.",
      'Se o material começar com "PRECISA DE AJUSTE", não envie: diga o que falta.',
      "Depois de enviar, entregue uma linha dizendo para quem foi.",
    ]
      .filter(Boolean)
      .join(" ");
  }
  return e.descricao;
}

/**
 * O roteiro dividido como modelo de tarefa. Cada etapa vira uma parte com a receita dela (r1, r2...),
 * ligado às etapas de que depende; toda etapa recebe também o pedido. No fim:
 * - "Resultado": o trabalho final (o que não alimenta outra etapa de trabalho);
 * - "Envio por e-mail": a confirmação de cada envio, quando houver.
 *
 * Agendado (`agendado`): não há material novo a cada vez, então não há entrada; o pedido vai
 * na instrução das primeiras etapas (como no roteiro individual agendado, D37).
 */
export function modeloDaEquipe(roteiro: Roteiro, pedido: string, opcoes: { agendado?: boolean; formato?: Formato } = {}): Modelo {
  const etapas = roteiro.etapas;
  const envio = (n: number) => etapas[n - 1]?.tipo === "enviar_email";
  const usadaPorTrabalho = new Set(etapas.flatMap((e, i) => (envio(i + 1) ? [] : (e.depende_de ?? []))));
  const finais = etapas.flatMap((e, i) => (!envio(i + 1) && !usadaPorTrabalho.has(i + 1) ? [idDaEtapa(i + 1)] : []));
  const envios = etapas.flatMap((e, i) => (envio(i + 1) ? [idDaEtapa(i + 1)] : []));
  const textoPedido = textoDaPessoa(pedido) || pedido.trim();

  const blocos: EtapaModelo[] = etapas.map((e, i): EtapaModelo => {
    const deps = (e.depende_de ?? []).map(idDaEtapa);
    const instrucoes = tarefaDaEtapa(e);
    // Etapa 21: a IA que a pessoa escolheu para a etapa vai para a parte.
    const ia = e.motor ? { motor: e.motor } : {};
    const titulo = e.tipo === "revisar" ? { titulo: "Revisar antes de sair" } : e.tipo === "enviar_email" ? { titulo: "Enviar por e-mail" } : {};
    const receita = e.receita ?? PORTA_DE_ENTRADA;
    if (opcoes.agendado) {
      return { id: idDaEtapa(i + 1), tipo: "parte", receita, ...titulo, instrucoes: deps.length ? instrucoes : `${instrucoes}\n\nPedido: ${textoPedido}`, de: deps, ...ia };
    }
    return { id: idDaEtapa(i + 1), tipo: "parte", receita, ...titulo, instrucoes, de: ["pedido", ...deps], ...ia };
  });

  return {
    id: "roteiro-equipe",
    nome: roteiro.titulo,
    descricao: roteiro.quando.tipo === "agendado" ? roteiro.quando.descricao : "Roteiro do pedido, conferido por você.",
    agendamento: opcoes.agendado ? (roteiro.quando.agendamento ?? { tipo: "manual" }) : { tipo: "manual" },
    etapas: [
      ...(opcoes.agendado ? [] : [{ id: "pedido", tipo: "entrada", rotulo: "Pedido", descricao: "O que você pediu, com os arquivos anexados." } as EtapaModelo]),
      ...blocos,
      ...(finais.length ? [{ id: "resultado", tipo: "saida", rotulo: "Resultado", formato: opcoes.formato ?? "texto", de: finais } as EtapaModelo] : []),
      ...(envios.length ? [{ id: "envio", tipo: "saida", rotulo: "Envio por e-mail", formato: "texto", de: envios } as EtapaModelo] : []),
    ],
  };
}
