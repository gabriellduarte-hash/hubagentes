/**
 * Planejador (etapa 5, arquitetura §7): "a IA planeja; o Workflow Engine executa".
 *
 * A IA lê o pedido e propõe um plano: as partes do trabalho, a receita de cada uma e a ordem. O
 * plano vira um modelo de tarefa (o mesmo formato dos modelos prontos), então o fluxo, o
 * compilador (DAG, ciclos), a execução, as aprovações e a conversa são os que já existem. A
 * pessoa vê o plano antes de começar e pode mudar.
 *
 * Limites (§7.3): até 4 partes por plano; cada parte só depende de partes anteriores (não tem
 * como fazer ciclo).
 */
import { z } from "zod";
import { type Buscar, type ConversaExterna, conversar, ErroMotor, type MensagemChat, mensagensSimples, type Provedor } from "./ia";
import type { Catalogo } from "./catalogo";
import type { EtapaModelo, Modelo } from "./modelos";

export const MAXIMO_DE_ETAPAS = 4;

const Formato = z.enum(["texto", "documento", "planilha", "email"]);

export const PlanoDaEquipe = z.object({
  titulo: z.string().trim().min(1).max(80),
  resumo: z.string().trim().default(""),
  etapas: z
    .array(
      z.preprocess(
        // De antes da D82, o plano dizia "cargo".
        (e) => (typeof e === "object" && e !== null && "cargo" in e && !("receita" in e) ? { ...e, receita: (e as { cargo: unknown }).cargo } : e),
        z.object({
        id: z
          .string()
          .trim()
          .transform((s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "")),
        receita: z.string().trim(),
        instrucao: z.string().trim().min(1),
        depende_de: z.array(z.string().trim()).default([]),
      }),
      ),
    )
    .min(1),
  formato: Formato.catch("texto").default("texto"),
  aprovacao: z.boolean().catch(false).default(false),
});
export type PlanoDaEquipe = z.infer<typeof PlanoDaEquipe>;

/** As instruções do planejador: as receitas, as capacidades e o formato da resposta. */
export function instrucoesDoPlanejador(catalogo: Catalogo): string {
  const receitas = [...catalogo.values()].map(
    (c) => `- ${c.id} (${c.nome}): ${c.descricao} Capacidades: ${c.capacidades.join(", ") || "—"}.`,
  );
  return [
    "Você planeja o trabalho do HUD de Criação: recebe o pedido e divide em partes, só quando isso ajuda.",
    "Leia o pedido e decida as partes, a receita de cada uma e a ordem. As receitas:",
    ...receitas,
    "",
    "Regras do plano:",
    `- Use o mínimo de partes que resolve: um pedido simples é uma parte só. No máximo ${MAXIMO_DE_ETAPAS} partes.`,
    "- Cada parte segue uma receita da lista, com uma instrução clara do que fazer nela.",
    "- depende_de lista os ids das partes anteriores cujo resultado a parte usa. Partes sem dependência entre si rodam em paralelo.",
    "- Só ponha uma revisão (revisor-qualidade) se o resultado for sair para fora (cliente, público) ou se o pedido pedir.",
    "- aprovacao: true quando o resultado precisa da pessoa antes de valer (mensagem para fora, decisão).",
    "- formato do resultado final: texto, documento, planilha ou email.",
    "",
    "Responda SÓ com um JSON, sem texto em volta, assim:",
    '{"titulo":"…","resumo":"uma frase do plano","etapas":[{"id":"pesquisa","receita":"pesquisador","instrucao":"…","depende_de":[]},{"id":"analise","receita":"analista-dados","instrucao":"…","depende_de":["pesquisa"]}],"formato":"documento","aprovacao":false}',
  ].join("\n");
}

/** O primeiro objeto JSON do texto (o modelo às vezes embrulha em ```json ou comenta em volta). */
function extrairJson(texto: string): unknown {
  const cercado = /```(?:json)?\s*([\s\S]*?)```/i.exec(texto)?.[1];
  const fonte = cercado ?? texto;
  const inicio = fonte.indexOf("{");
  const fim = fonte.lastIndexOf("}");
  if (inicio < 0 || fim <= inicio) throw new Error("não veio um JSON");
  return JSON.parse(fonte.slice(inicio, fim + 1));
}

/**
 * Lê e arruma o plano: receitas que existem, ids únicos, dependências só para trás, no máximo
 * 4 etapas. Lança com o problema (para pedir ao modelo que corrija).
 */
export function lerPlano(texto: string, catalogo: Catalogo): PlanoDaEquipe {
  const bruto = PlanoDaEquipe.safeParse(extrairJson(texto));
  if (!bruto.success) throw new Error(bruto.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "));
  const plano = bruto.data;
  const vistos = new Set<string>();
  const etapas: PlanoDaEquipe["etapas"] = [];
  for (const [i, e] of plano.etapas.slice(0, MAXIMO_DE_ETAPAS).entries()) {
    const receita = catalogo.get(e.receita) ?? [...catalogo.values()].find((c) => c.nome.toLowerCase() === e.receita.toLowerCase());
    if (!receita) throw new Error(`a parte ${i + 1} usa a receita "${e.receita}", que não existe`);
    let id = e.id || `etapa-${i + 1}`;
    if (id === "pedido" || id === "resultado" || id === "aprovar" || vistos.has(id)) id = `${id}-${i + 1}`;
    etapas.push({ id, receita: receita.id, instrucao: e.instrucao, depende_de: e.depende_de.filter((d) => vistos.has(d)) });
    vistos.add(id);
  }
  return { ...plano, etapas };
}

export interface OpcoesPlanejar {
  provedor: Provedor;
  chave: string;
  modelo: string;
  pedido: string;
  catalogo: Catalogo;
  buscar?: Buscar;
  sinal?: AbortSignal;
  /** D39: a conversa por outro caminho (o Claude pela API, no hub). */
  conversar?: ConversaExterna | undefined;
}

/** A IA monta o plano. Se o JSON vier torto, pede uma correção uma vez. */
export async function planejar(op: OpcoesPlanejar): Promise<PlanoDaEquipe> {
  const mensagens: MensagemChat[] = [
    { role: "system", content: instrucoesDoPlanejador(op.catalogo) },
    { role: "user", content: op.pedido },
  ];
  const opcoes = { ...(op.buscar ? { buscar: op.buscar } : {}), ...(op.sinal ? { sinal: op.sinal } : {}) };
  let ultimoProblema = "";
  for (let tentativa = 1; tentativa <= 2; tentativa++) {
    const resposta = op.conversar ? await op.conversar(op.modelo, mensagensSimples(mensagens)) : await conversar(op.provedor, op.chave, op.modelo, mensagens, opcoes);
    try {
      return lerPlano(resposta.texto, op.catalogo);
    } catch (erro) {
      ultimoProblema = erro instanceof Error ? erro.message : String(erro);
      mensagens.push({ role: "assistant", content: resposta.texto });
      mensagens.push({ role: "user", content: `O plano teve um problema: ${ultimoProblema}. Responda de novo, só com o JSON corrigido.` });
    }
  }
  throw new ErroMotor("resposta", `A IA não conseguiu montar um plano (${ultimoProblema}).`, undefined, {
    texto: "Tente de novo ou escolha um modelo maior.",
  });
}

/**
 * O plano como modelo de tarefa: pedido → etapas → (aprovação) → resultado. Toda etapa recebe
 * o pedido original, além do resultado das etapas de que depende.
 */
export function modeloDoPlano(plano: PlanoDaEquipe): Modelo {
  const dependentes = new Set(plano.etapas.flatMap((e) => e.depende_de));
  const finais = plano.etapas.filter((e) => !dependentes.has(e.id)).map((e) => e.id);
  // Aprovação precisa de exatamente uma parte antes (regra do compilador).
  const aprovar = plano.aprovacao && finais.length === 1;
  const etapas: EtapaModelo[] = [
    { id: "pedido", tipo: "entrada", rotulo: "Pedido", descricao: "O que você pediu, com os arquivos anexados." },
    ...plano.etapas.map(
      (e): EtapaModelo => ({ id: e.id, tipo: "parte", receita: e.receita, instrucoes: e.instrucao, de: ["pedido", ...e.depende_de] }),
    ),
    ...(aprovar ? [{ id: "aprovar", tipo: "aprovacao", rotulo: "Aprovar o resultado", de: finais[0]! } as EtapaModelo] : []),
    { id: "resultado", tipo: "saida", rotulo: "Resultado", formato: plano.formato, de: aprovar ? ["aprovar"] : finais },
  ];
  return {
    id: "plano",
    nome: plano.titulo,
    descricao: plano.resumo,
    agendamento: { tipo: "manual" },
    etapas,
  };
}
