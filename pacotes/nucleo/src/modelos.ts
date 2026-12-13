/**
 * Modelos prontos de tarefa: o ponto de partida de quem não quer montar um fluxo do zero.
 * Cada parte de um modelo segue uma receita interna (D82: sem agentes). Os ids dos modelos não
 * mudaram: as tarefas antigas continuam apontando para eles. A parte principal usa o trabalho de
 * sempre da receita; partes com pedido diferente levam instruções próprias.
 */
import type { Agendamento, Arquetipo, Fluxo, Motor, No } from "./esquema";

type Formato = "texto" | "email" | "planilha" | "documento";

export type EtapaModelo =
  | { id: string; tipo: "entrada"; rotulo: string; descricao?: string }
  /** Sem `instrucoes`, a parte faz o trabalho de sempre da receita. */
  | { id: string; tipo: "parte"; receita: string; titulo?: string; instrucoes?: string; de: string[]; motor?: Motor }
  | { id: string; tipo: "aprovacao"; rotulo: string; de: string }
  | { id: string; tipo: "saida"; rotulo: string; formato: Formato; de: string[] };

export interface Modelo {
  id: string;
  nome: string;
  descricao: string;
  /** A receita principal (interna: o formato do resultado de um pedido avulso dela sai daqui). */
  receita?: string;
  agendamento: Agendamento;
  etapas: EtapaModelo[];
}

const DIAS_UTEIS = ["seg", "ter", "qua", "qui", "sex"] as const;

export const MODELOS: readonly Modelo[] = [
  {
    id: "triagem-emails",
    nome: "Triagem de e-mails",
    descricao: "Separa os e-mails do dia por urgência e resume cada um.",
    receita: "assistente-geral",
    agendamento: { tipo: "semanal", dias: [...DIAS_UTEIS], hora: "08:00" },
    etapas: [
      { id: "emails", tipo: "entrada", rotulo: "E-mails do dia", descricao: "Cole os e-mails como texto." },
      {
        id: "triagem",
        tipo: "parte",
        receita: "assistente-geral",
        de: ["emails"],
      },
      { id: "resultado", tipo: "saida", rotulo: "Triagem do dia", formato: "texto", de: ["triagem"] },
    ],
  },
  {
    id: "responder-clientes",
    nome: "Responder clientes",
    descricao: "Escreve rascunhos de resposta e espera sua aprovação.",
    receita: "assistente-geral",
    agendamento: { tipo: "semanal", dias: [...DIAS_UTEIS], hora: "09:00" },
    etapas: [
      { id: "mensagens", tipo: "entrada", rotulo: "Mensagens de clientes" },
      {
        id: "respostas",
        tipo: "parte",
        receita: "assistente-geral",
        de: ["mensagens"],
      },
      { id: "revisar", tipo: "aprovacao", rotulo: "Revisar respostas", de: "respostas" },
      { id: "resultado", tipo: "saida", rotulo: "Respostas aprovadas", formato: "email", de: ["revisar"] },
    ],
  },
  {
    id: "posts-semana",
    nome: "Posts da semana",
    descricao: "Transforma as novidades em posts, revisados antes de você aprovar.",
    receita: "criador-conteudo",
    agendamento: { tipo: "semanal", dias: ["seg"], hora: "10:00" },
    etapas: [
      { id: "novidades", tipo: "entrada", rotulo: "Novidades da semana" },
      {
        id: "posts",
        tipo: "parte",
        receita: "criador-conteudo",
        de: ["novidades"],
      },
      {
        id: "revisao",
        tipo: "parte",
        receita: "revisor-qualidade",
        instrucoes: "Revise os posts: ortografia, tom da marca e promessas que não estejam no material.",
        de: ["novidades", "posts"],
      },
      { id: "aprovar", tipo: "aprovacao", rotulo: "Aprovar posts", de: "revisao" },
      { id: "resultado", tipo: "saida", rotulo: "Posts aprovados", formato: "texto", de: ["aprovar"] },
    ],
  },
  {
    id: "resumo-financeiro",
    nome: "Resumo financeiro",
    descricao: "Monta a tabela de contas da semana e destaca o que vence.",
    receita: "analista-dados",
    agendamento: { tipo: "semanal", dias: ["sex"], hora: "16:00" },
    etapas: [
      { id: "extratos", tipo: "entrada", rotulo: "Extrato e boletos", descricao: "Cole o extrato e os boletos como texto." },
      {
        id: "tabela",
        tipo: "parte",
        receita: "analista-dados",
        de: ["extratos"],
      },
      { id: "resultado", tipo: "saida", rotulo: "Resumo financeiro", formato: "planilha", de: ["tabela"] },
    ],
  },
  {
    id: "triagem-curriculos",
    nome: "Triagem de currículos",
    descricao: "Compara candidatos com a vaga e monta um quadro para você decidir.",
    receita: "estrategista",
    agendamento: { tipo: "manual" },
    etapas: [
      { id: "vaga", tipo: "entrada", rotulo: "Vaga e currículos" },
      {
        id: "quadro",
        tipo: "parte",
        receita: "estrategista",
        de: ["vaga"],
      },
      { id: "revisar", tipo: "aprovacao", rotulo: "Revisar quadro", de: "quadro" },
      { id: "resultado", tipo: "saida", rotulo: "Quadro de candidatos", formato: "documento", de: ["revisar"] },
    ],
  },
  {
    id: "relatorio-andamento",
    nome: "Relatório de andamento",
    descricao: "Resume a semana da equipe com riscos e próximos passos.",
    receita: "estrategista",
    agendamento: { tipo: "semanal", dias: ["sex"], hora: "17:00" },
    etapas: [
      { id: "andamento", tipo: "entrada", rotulo: "Andamento das tarefas" },
      {
        id: "relatorio",
        tipo: "parte",
        receita: "estrategista",
        de: ["andamento"],
      },
      { id: "resultado", tipo: "saida", rotulo: "Relatório semanal", formato: "documento", de: ["relatorio"] },
    ],
  },
  {
    id: "pesquisa-fornecedores",
    nome: "Pesquisa de fornecedores",
    descricao: "Compara opções lado a lado, com preço, prazo e fontes.",
    receita: "pesquisador",
    agendamento: { tipo: "manual" },
    etapas: [
      { id: "necessidade", tipo: "entrada", rotulo: "O que precisamos comprar" },
      {
        id: "comparativo",
        tipo: "parte",
        receita: "pesquisador",
        de: ["necessidade"],
      },
      { id: "resultado", tipo: "saida", rotulo: "Comparativo", formato: "documento", de: ["comparativo"] },
    ],
  },
  {
    id: "revisao-documento",
    nome: "Revisão de documento",
    descricao: "Corrige um texto e lista cada correção com o motivo.",
    receita: "revisor-qualidade",
    agendamento: { tipo: "manual" },
    etapas: [
      { id: "documento", tipo: "entrada", rotulo: "Documento para revisar" },
      {
        id: "revisao",
        tipo: "parte",
        receita: "revisor-qualidade",
        de: ["documento"],
      },
      { id: "resultado", tipo: "saida", rotulo: "Documento revisado", formato: "documento", de: ["revisao"] },
    ],
  },
  {
    id: "corrigir-bug",
    nome: "Corrigir um bug",
    descricao: "Uma IA propõe a correção com o diff, outra revisa e você aprova.",
    receita: "desenvolvedor",
    agendamento: { tipo: "manual" },
    etapas: [
      { id: "problema", tipo: "entrada", rotulo: "Problema e código", descricao: "O que acontece, o erro e o trecho de código." },
      { id: "correcao", tipo: "parte", receita: "desenvolvedor", de: ["problema"] },
      {
        id: "revisao",
        tipo: "parte",
        receita: "revisor-qualidade",
        instrucoes: "Revise a mudança de código: o que pode quebrar, o que falta testar e se o motivo de cada mudança está claro.",
        de: ["problema", "correcao"],
      },
      { id: "aprovar", tipo: "aprovacao", rotulo: "Aprovar a correção", de: "revisao" },
      { id: "resultado", tipo: "saida", rotulo: "Correção proposta", formato: "documento", de: ["aprovar"] },
    ],
  },
  {
    id: "investigar-problema",
    nome: "Investigar um problema",
    descricao: "Acha a causa provável de um problema técnico, com evidências e como resolver.",
    receita: "investigador-tecnico",
    agendamento: { tipo: "manual" },
    etapas: [
      { id: "sintomas", tipo: "entrada", rotulo: "O que está acontecendo", descricao: "Erros, logs, prints e quando começou." },
      { id: "diagnostico", tipo: "parte", receita: "investigador-tecnico", de: ["sintomas"] },
      { id: "resultado", tipo: "saida", rotulo: "Diagnóstico", formato: "documento", de: ["diagnostico"] },
    ],
  },
];

export const MODELO_EM_BRANCO: Modelo = {
  id: "em-branco",
  nome: "Em branco",
  descricao: "Só a entrada e a saída. Você coloca as partes do trabalho.",
  agendamento: { tipo: "manual" },
  etapas: [
    { id: "entrada", tipo: "entrada", rotulo: "Material de entrada" },
    { id: "saida", tipo: "saida", rotulo: "Resultado", formato: "texto", de: [] },
  ],
};

export const modeloDaReceita = (receita: string): Modelo | undefined => MODELOS.find((m) => m.receita === receita);

/** O que a parte faz num pedido avulso: o que foi pedido, ou o trabalho de sempre. */
export const INSTRUCAO_AVULSA =
  "Atenda ao pedido que veio no material. Se o material não disser o que fazer, faça o trabalho de sempre desta receita.";

/**
 * Um pedido feito de uma vez (D17): material → uma parte → resultado, sem agenda e sem aprovação
 * no meio (o resultado já chega para a pessoa). O formato do resultado é o do modelo da receita
 * (documento para a revisão, planilha para os dados...).
 */
export function modeloAvulso(receita: Arquetipo): Modelo {
  const daReceita = modeloDaReceita(receita.id)?.etapas.find((e) => e.tipo === "saida");
  const formato = daReceita?.tipo === "saida" ? daReceita.formato : "texto";
  return {
    id: `pedidos-${receita.id}`,
    nome: "Pedido",
    descricao: "Escreva ou anexe o que precisa e o trabalho começa.",
    receita: receita.id,
    agendamento: { tipo: "manual" },
    etapas: [
      { id: "pedido", tipo: "entrada", rotulo: "Pedido", descricao: "O que você pediu, com os arquivos anexados." },
      { id: "trabalho", tipo: "parte", receita: receita.id, instrucoes: INSTRUCAO_AVULSA, de: ["pedido"] },
      { id: "resultado", tipo: "saida", rotulo: "Resultado", formato, de: ["trabalho"] },
    ],
  };
}

/** As receitas que o modelo usa, sem repetir, na ordem em que aparecem. */
export const receitasDoModelo = (modelo: Modelo): string[] => [
  ...new Set(modelo.etapas.flatMap((e) => (e.tipo === "parte" ? [e.receita] : []))),
];

/** Monta o fluxo do modelo. As posições ficam de fora: quem desenha (o HUD) calcula. */
export function fluxoDoModelo(modelo: Modelo): Fluxo {
  const nos: No[] = modelo.etapas.map((e) => {
    switch (e.tipo) {
      case "entrada":
        return e.descricao
          ? { id: e.id, tipo: "entrada", rotulo: e.rotulo, descricao: e.descricao }
          : { id: e.id, tipo: "entrada", rotulo: e.rotulo };
      case "parte":
        return {
          id: e.id,
          tipo: "parte",
          receita: e.receita,
          ...(e.titulo ? { titulo: e.titulo } : {}),
          instrucoes: e.instrucoes ?? "",
          ...(e.motor ? { motor: e.motor } : {}),
        };
      case "aprovacao":
        return { id: e.id, tipo: "aprovacao", rotulo: e.rotulo };
      case "saida":
        return { id: e.id, tipo: "saida", rotulo: e.rotulo, formato: e.formato };
    }
  });
  const ligacoes = modelo.etapas.flatMap((e) => {
    if (e.tipo === "entrada") return [];
    const origens = e.tipo === "aprovacao" ? [e.de] : e.de;
    return origens.map((de) => ({ de, para: e.id }));
  });
  return { nos, ligacoes };
}
