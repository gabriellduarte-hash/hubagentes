/**
 * Inteligência operacional (D40): como a equipe está indo, e o que ajustar.
 *
 * Os números vêm de dois lugares que o hub já guarda:
 * - o consumo de cada chamada de IA (a tabela `uso`, etapa 4): etapas, falhas, tempo, tokens e
 *   ferramentas, por agente e por IA;
 * - a conversa de cada tarefa (os eventos): retrabalho (etapa refeita depois de um ajuste),
 *   avisos do hub na entrega (D36/D37) e as revisões do Hex que pediram ajuste.
 *
 * As regras são simples e explicáveis: cada sugestão diz o número que a disparou e o que fazer.
 * Nenhuma muda nada sozinha; a única troca automática é a reserva da política (a IA da equipe
 * assume quando a do agente falha), e ela fica registrada na conversa.
 */
import type { Agente, Politica, Vida } from "./esquema";
import { POLITICA_PADRAO } from "./politica";
import { pedeAjuste, REVISOR } from "./orquestracao";

export interface NumerosDeUso {
  /** Chamadas de IA (uma etapa pode ter várias: as voltas com ferramentas e as ajudas). */
  etapas: number;
  falhas: number;
  ms_medio: number;
  tokens: number;
  ferramentas: number;
}

export interface Desempenho {
  desde: string;
  dias: number;
  total: NumerosDeUso;
  por_agente: (NumerosDeUso & { agente_id: string })[];
  /** Etapa 17: o contexto médio que entrou (tokens estimados), a janela da IA e as etapas que tiveram corte. */
  por_ia: (NumerosDeUso & { provedor: string; modelo: string; contexto_medio?: number; janela?: number; com_corte?: number })[];
  por_dia: { dia: string; etapas: number; falhas: number }[];
  /** Da conversa: por agente, quantas etapas foram refeitas, e quantas entregas vieram com aviso do hub. */
  conversa: {
    por_agente: Record<string, { entregas: number; refeitas: number; avisos: number }>;
    revisoes: { total: number; com_ajuste: number };
    execucoes: number;
  };
}

/** Os números da conversa (eventos das tarefas) desde uma data. */
export function numerosDaConversa(vidas: Readonly<Record<string, Vida>>, agentes: readonly Pick<Agente, "id" | "arquetipo">[], desde: string): Desempenho["conversa"] {
  const por_agente: Desempenho["conversa"]["por_agente"] = {};
  const revisores = new Set(agentes.filter((a) => a.arquetipo === REVISOR).map((a) => a.id));
  const revisoes = { total: 0, com_ajuste: 0 };
  let execucoes = 0;
  const de = (id: string) => (por_agente[id] ??= { entregas: 0, refeitas: 0, avisos: 0 });
  for (const vida of Object.values(vidas)) {
    for (const e of vida.eventos) {
      if (e.em < desde) continue;
      if (e.tipo === "execucao_iniciada") execucoes++;
      if (e.tipo === "etapa" && Number(e.dados?.tentativa ?? 1) > 1) de(e.autor).refeitas++;
      if (e.tipo !== "entrega") continue;
      de(e.autor).entregas++;
      if (typeof e.dados?.aviso === "string") de(e.autor).avisos++;
      if (revisores.has(e.autor)) {
        revisoes.total++;
        if (pedeAjuste(e.texto)) revisoes.com_ajuste++;
      }
    }
  }
  return { por_agente, revisoes, execucoes };
}

export interface Sugestao {
  nivel: "atencao" | "dica";
  texto: string;
  /** Onde resolver no painel. */
  onde?: "motores" | "equipe" | "ferramentas" | "caderno";
}

const pct = (parte: number, todo: number) => Math.round((100 * parte) / Math.max(1, todo));
const minutos = (ms: number) => (ms >= 60_000 ? `${(ms / 60_000).toFixed(1).replace(".", ",")} min` : `${Math.round(ms / 1000)} s`);

/**
 * As regras (D40). Cada uma olha um número e, passando do limite, sugere o que fazer.
 * `nomes`: o nome de cada agente pelo id ("Dot"); `ias`: o nome de cada IA ("Groq").
 */
export function sugestoesDeDesempenho(
  d: Desempenho,
  ctx: { nomes: (agenteId: string) => string; ias: (provedor: string) => string; politica?: Politica | undefined },
): Sugestao[] {
  const politica = ctx.politica ?? POLITICA_PADRAO;
  const s: Sugestao[] = [];
  if (!d.total.etapas && !d.conversa.execucoes) {
    return [{ nivel: "dica", texto: "Ainda sem dados neste período: depois de algumas execuções, os números e as sugestões aparecem aqui." }];
  }

  // 1) IA que falha muito.
  for (const ia of d.por_ia) {
    if (ia.etapas >= 4 && ia.falhas / ia.etapas >= 0.3) {
      s.push({
        nivel: "atencao",
        texto: `${ctx.ias(ia.provedor)} (${ia.modelo}) falhou em ${pct(ia.falhas, ia.etapas)}% das chamadas (${ia.falhas} de ${ia.etapas}). Troque o modelo, ou conecte outra IA${politica.reserva ? " (com a reserva ligada, a IA da equipe assume quando a do agente falha)" : " e ligue a reserva em Avançado"}.`,
        onde: "motores",
      });
    }
  }
  // 2) IA do computador lenta: a equipe espera muito.
  for (const ia of d.por_ia) {
    if (ia.provedor === "ollama" && ia.etapas >= 3 && ia.ms_medio > 3 * 60_000) {
      s.push({
        nivel: "dica",
        texto: `No Ollama, cada chamada levou em média ${minutos(ia.ms_medio)}. Para pedidos com a equipe, uma IA da nuvem deixa tudo mais rápido e roda etapas ao mesmo tempo.`,
        onde: "motores",
      });
    }
  }
  // 3) Retrabalho alto: o agente não está entendendo o que a pessoa quer.
  for (const [id, n] of Object.entries(d.conversa.por_agente)) {
    if (n.entregas >= 3 && n.refeitas / n.entregas >= 0.3) {
      s.push({
        nivel: "atencao",
        texto: `Você pediu ajuste em ${pct(n.refeitas, n.entregas)}% das entregas de ${ctx.nomes(id)}. Vale completar o Caderno (regras, exemplos) ou as respostas do cargo dele.`,
        onde: "caderno",
      });
    }
  }
  // 4) Avisos do hub na entrega (disse que enviou e não enviou; etapa do roteiro não feita).
  for (const [id, n] of Object.entries(d.conversa.por_agente)) {
    if (n.avisos >= 2) {
      s.push({
        nivel: "atencao",
        texto: `${ctx.nomes(id)} entregou ${n.avisos} vezes com aviso do hub (algo do roteiro não foi feito). Se for envio de e-mail, conecte o e-mail em Ferramentas.`,
        onde: "ferramentas",
      });
    }
  }
  // 5) A revisão do Hex pegando muito erro antes de sair.
  const { total, com_ajuste } = d.conversa.revisoes;
  if (total >= 2 && com_ajuste / total >= 0.5) {
    s.push({
      nivel: "atencao",
      texto: `O Hex pediu ajuste em ${com_ajuste} de ${total} revisões antes de sair. Os resultados estão chegando com dados que não conferem: confira o material que vai no pedido.`,
    });
  }
  // 6) Política: tudo em uma IA do computador com 1 por vez, e há pedidos com a equipe.
  const local = d.por_ia.filter((ia) => ia.provedor === "ollama").reduce((t, ia) => t + ia.etapas, 0);
  if (local >= 6 && local === d.total.etapas && politica.simultaneas.local === 1) {
    s.push({
      nivel: "dica",
      texto: "Toda a equipe roda no Ollama, uma etapa por vez. Se o computador aguentar (memória sobrando), dá para subir para 2 em Avançado > Como a equipe divide o trabalho.",
      onde: "motores",
    });
  }
  // 8) Etapa 17: o contexto não coube na janela da IA e o hub precisou cortar.
  for (const ia of d.por_ia) {
    const cortadas = ia.com_corte ?? 0;
    if (cortadas >= 2 && cortadas / Math.max(1, ia.etapas) >= 0.2) {
      s.push({
        nivel: "atencao",
        texto:
          ia.provedor === "ollama"
            ? `No Ollama, o material não coube no contexto em ${cortadas} etapas e o hub precisou cortar (o contexto está em ${(ia.janela ?? 0).toLocaleString("pt-BR")} tokens). Aumente o "Context length" no app do Ollama e informe o mesmo número em IA da equipe > Avançado.`
            : `Em ${ctx.ias(ia.provedor)} (${ia.modelo}), o material não coube no contexto em ${cortadas} etapas e o hub precisou cortar. Para pedidos grandes, use uma IA com contexto maior (Claude, Gemini).`,
        onde: "motores",
      });
    }
  }
  // 7) Tudo certo (com dados suficientes), ou ainda pouco para dizer.
  if (!s.length && d.total.etapas >= 5) {
    s.push({ nivel: "dica", texto: `Tudo certo: ${pct(d.total.etapas - d.total.falhas, d.total.etapas)}% das chamadas deram certo neste período, sem retrabalho fora do comum.` });
  } else if (!s.length) {
    s.push({ nivel: "dica", texto: "Nada fora do comum até aqui. Com mais execuções, as sugestões ficam mais certeiras." });
  }
  return s;
}
