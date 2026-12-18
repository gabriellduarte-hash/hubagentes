/**
 * A pasta de conhecimento de um projeto (Etapa 15, D54, D55): arquivos Markdown comuns dentro de
 * `.hubagentes/`, na pasta do projeto. Qualquer editor abre; o hub lê e escreve com cuidado
 * (nunca por cima de uma edição de fora).
 *
 *   .hubagentes/
 *     PROJETO.md        o objetivo, o escopo e a situação (oficial: mudar é proposta)
 *     ESTADO_ATUAL.md   o que está em andamento, os bloqueios e os próximos passos
 *     CONVENCOES.md     os combinados do projeto (oficial)
 *     decisoes/         uma decisão por arquivo (oficial)
 *
 * Cada arquivo começa com propriedades (frontmatter YAML: `tipo`, `projeto`, `situacao`...).
 * Aqui só o que é puro (textos e caminhos); ler e gravar o disco fica no servidor.
 */
import { type AndamentoDoProjeto, PEDIDO_DE_REGISTRO, type SituacaoNoProjeto } from "./historico";

export const PASTA_DE_CONHECIMENTO = ".hubagentes";
export const PASTA_DE_DECISOES = "decisoes";

/** Os documentos que o hub conhece, pelo nome que o agente usa na ferramenta. */
export const DOCUMENTOS_DO_PROJETO = {
  projeto: { arquivo: "PROJETO.md", titulo: "Visão geral", oficial: true },
  estado: { arquivo: "ESTADO_ATUAL.md", titulo: "Estado atual", oficial: false },
  convencoes: { arquivo: "CONVENCOES.md", titulo: "Convenções", oficial: true },
} as const;
export type TipoDeDocumento = keyof typeof DOCUMENTOS_DO_PROJETO | "decisao";

export type Propriedades = Record<string, string>;

/** "2026-12-01", do jeito que o arquivo guarda. */
export const dataDoArquivo = (d: Date) => d.toISOString().slice(0, 10);

// ─── propriedades do topo (um YAML simples: uma "chave: valor" por linha) ───

const precisaAspas = (v: string) => v === "" || /^[\s"'[{>|*&!%@`#-]|[:#]\s|:$|\s$|^(true|false|null|yes|no|~|-?\d+(\.\d+)?)$/i.test(v);

/** O Markdown com as propriedades no topo (as que já existiam ficam, as novas trocam). */
export function comPropriedades(corpo: string, propriedades: Propriedades): string {
  const linhas = Object.entries(propriedades).map(([k, v]) => `${k}: ${precisaAspas(v) ? JSON.stringify(v) : v}`);
  return `---\n${linhas.join("\n")}\n---\n\n${corpo.trim()}\n`;
}

/** Separa as propriedades do topo e o corpo. Sem propriedades, tudo é corpo. */
export function lerPropriedades(md: string): { propriedades: Propriedades; corpo: string } {
  const texto = md.replace(/^﻿/, "");
  const m = /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(texto);
  if (!m) return { propriedades: {}, corpo: texto };
  const propriedades: Propriedades = {};
  for (const linha of m[1]!.split(/\r?\n/)) {
    const par = /^([\w-]+):\s*(.*)$/.exec(linha);
    if (!par) continue;
    let valor = par[2]!.trim();
    if (valor.startsWith('"') && valor.endsWith('"') && valor.length >= 2) {
      try {
        valor = JSON.parse(valor) as string;
      } catch {
        valor = valor.slice(1, -1);
      }
    } else if (valor.startsWith("'") && valor.endsWith("'") && valor.length >= 2) {
      valor = valor.slice(1, -1).replace(/''/g, "'");
    }
    propriedades[par[1]!] = valor;
  }
  return { propriedades, corpo: texto.slice(m[0].length).replace(/^\s*\n/, "") };
}

// ─── os modelos de quando o projeto nasce ───

/** Os arquivos de um projeto novo. Quem já tem `.hubagentes/` mantém os seus (o servidor não sobrescreve). */
export function modelosDoProjeto(nome: string, agora: Date): { caminho: string; conteudo: string }[] {
  const data = dataDoArquivo(agora);
  return [
    {
      caminho: DOCUMENTOS_DO_PROJETO.projeto.arquivo,
      conteudo: comPropriedades(
        [
          `# ${nome}`,
          "",
          "## Objetivo",
          "",
          "*O que este projeto quer alcançar, em uma ou duas frases.*",
          "",
          "## Escopo",
          "",
          "*O que entra e o que fica de fora.*",
          "",
          "## Situação",
          "",
          "Começando.",
        ].join("\n"),
        { tipo: "projeto", projeto: nome, situacao: "ativo", atualizado_em: data },
      ),
    },
    {
      caminho: DOCUMENTOS_DO_PROJETO.estado.arquivo,
      conteudo: comPropriedades(
        ["# Estado atual", "", "## Em andamento", "", "## Bloqueios", "", "## Próximos passos"].join("\n"),
        { tipo: "estado", projeto: nome, atualizado_em: data },
      ),
    },
    {
      caminho: DOCUMENTOS_DO_PROJETO.convencoes.arquivo,
      conteudo: comPropriedades(
        ["# Convenções", "", "*Os combinados do projeto: nomes, formatos, o que sempre fazer e o que nunca fazer.*"].join("\n"),
        { tipo: "convencoes", projeto: nome, atualizado_em: data },
      ),
    },
  ];
}

// ─── caminhos ───

/** "Usar Postgres no lugar do SQLite" → "usar-postgres-no-lugar-do-sqlite". */
export function lesma(texto: string, maximo = 60): string {
  return (
    texto
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, maximo)
      .replace(/-+$/, "") || "decisao"
  );
}

/** O arquivo de uma decisão nova: "decisoes/2026-12-01-titulo.md" (com -2, -3 se já existir). */
export function arquivoDaDecisao(titulo: string, agora: Date, existentes: readonly string[]): string {
  const base = `${PASTA_DE_DECISOES}/${dataDoArquivo(agora)}-${lesma(titulo)}`;
  const ja = new Set(existentes);
  let caminho = `${base}.md`;
  for (let i = 2; ja.has(caminho); i++) caminho = `${base}-${i}.md`;
  return caminho;
}

/** Mudar este documento precisa da pessoa? (o PROJETO.md, as convenções e as decisões) */
export function documentoOficial(caminho: string): boolean {
  const c = caminho.replace(/\\/g, "/");
  return c === DOCUMENTOS_DO_PROJETO.projeto.arquivo || c === DOCUMENTOS_DO_PROJETO.convencoes.arquivo || c.startsWith(`${PASTA_DE_DECISOES}/`);
}

/**
 * O documento inteiro como vai para o arquivo: o corpo novo, com as propriedades de antes (se o
 * arquivo já existia) e a data de hoje. O agente só escreve o corpo; o topo é do hub.
 */
export function montarDocumento(
  tipo: TipoDeDocumento,
  nomeDoProjeto: string,
  corpo: string,
  agora: Date,
  existente?: string,
  titulo?: string,
): string {
  const antes = existente ? lerPropriedades(existente).propriedades : {};
  const data = dataDoArquivo(agora);
  // O agente às vezes manda o topo junto: fica só o corpo.
  let limpo = lerPropriedades(corpo).corpo.trim();
  if (tipo === "decisao") {
    const t = (titulo ?? "").trim() || "Decisão";
    if (!/^#\s/.test(limpo)) limpo = `# ${t}\n\n${limpo}`;
    return comPropriedades(limpo, { tipo: "decisao", projeto: nomeDoProjeto, situacao: "aceita", data, ...antes, atualizado_em: data });
  }
  return comPropriedades(limpo, { tipo, projeto: nomeDoProjeto, ...antes, atualizado_em: data });
}

// ─── o que os agentes recebem ───

/** O corpo sem as linhas de modelo ("*Escreva aqui...*", em itálico sozinhas); vazio se só sobraram títulos. */
export function semModelo(corpo: string): string {
  const linhas = corpo
    .split(/\r?\n/)
    .filter((l) => !/^\s*([*_])[^*_\s].*\1\s*$/.test(l))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const temConteudo = linhas.split("\n").some((l) => l.trim() && !/^#{1,6}\s/.test(l.trim()));
  return temConteudo ? linhas : "";
}

const cortar = (texto: string, limite: number) =>
  texto.length <= limite ? texto : `${texto.slice(0, limite).replace(/\s+\S*$/, "")}\n\n[…cortado: leia o arquivo inteiro com ler_arquivo]`;

export interface DocumentoLido {
  /** Relativo a .hubagentes: "PROJETO.md", "decisoes/2026-12-01-x.md". */
  caminho: string;
  conteudo: string;
}

/**
 * A nota do projeto nas instruções de cada etapa: a visão geral, o estado, as convenções e a
 * lista das decisões, curtos. A Etapa 17 trocará os limites fixos por um orçamento por IA.
 */
export function notaDoProjeto(p: {
  nome: string;
  /** A pasta para mostrar ("~/projetos/loja"). */
  pasta: string;
  documentos: readonly DocumentoLido[];
  /** O agente tem a ferramenta atualizar_projeto. */
  comFerramenta: boolean;
}): string {
  const doc = (arquivo: string) => p.documentos.find((d) => d.caminho === arquivo);
  const corpo = (arquivo: string) => {
    const d = doc(arquivo);
    return d ? semModelo(lerPropriedades(d.conteudo).corpo) : "";
  };
  const pasta = `${p.pasta.replace(/[\\/]+$/, "")}/${PASTA_DE_CONHECIMENTO}`;
  const partes = [
    `## O projeto: ${p.nome}`,
    `Esta tarefa é do projeto "${p.nome}" (pasta ${p.pasta}). O que já se sabe dele está na pasta de conhecimento (${pasta}), resumida abaixo. Siga as convenções e respeite as decisões.`,
  ];
  const secoes: [string, string, number][] = [
    [DOCUMENTOS_DO_PROJETO.projeto.titulo, DOCUMENTOS_DO_PROJETO.projeto.arquivo, 2500],
    [DOCUMENTOS_DO_PROJETO.estado.titulo, DOCUMENTOS_DO_PROJETO.estado.arquivo, 2000],
    [DOCUMENTOS_DO_PROJETO.convencoes.titulo, DOCUMENTOS_DO_PROJETO.convencoes.arquivo, 2000],
  ];
  for (const [titulo, arquivo, limite] of secoes) {
    const texto = corpo(arquivo);
    partes.push(`### ${titulo} (${arquivo})`, texto ? cortar(texto, limite) : "(ainda vazio)");
  }
  const decisoes = p.documentos
    .filter((d) => d.caminho.startsWith(`${PASTA_DE_DECISOES}/`))
    .sort((a, b) => (a.caminho < b.caminho ? 1 : -1));
  if (decisoes.length) {
    const linhas = decisoes.slice(0, 15).map((d) => {
      const { propriedades, corpo: c } = lerPropriedades(d.conteudo);
      const titulo = /^#\s+(.+)$/m.exec(c)?.[1]?.trim() ?? d.caminho;
      const situacao = propriedades.situacao && propriedades.situacao !== "aceita" ? ` (${propriedades.situacao})` : "";
      return `- ${titulo}${situacao}: ${pasta}/${d.caminho}`;
    });
    if (decisoes.length > 15) linhas.push(`- …e mais ${decisoes.length - 15} (listar_pasta em ${pasta}/${PASTA_DE_DECISOES})`);
    partes.push(`### Decisões já tomadas (as mais novas primeiro; leia a inteira com ler_arquivo)`, linhas.join("\n"));
  }
  partes.push(
    p.comFerramenta
      ? [
          "### Para registrar no projeto",
          "Use atualizar_projeto, mandando o documento inteiro em Markdown:",
          "- estado: atualiza o ESTADO_ATUAL.md na hora (o que está em andamento, os bloqueios, os próximos passos);",
          "- projeto, convencoes ou decisao (com titulo): vira uma proposta que a pessoa aceita ou descarta.",
          `Não salve nada dentro de ${PASTA_DE_CONHECIMENTO} com outras ferramentas.`,
          "Para achar algo de antes (uma decisão, uma entrega, um pedido), use buscar_no_projeto.",
          "",
          PEDIDO_DE_REGISTRO,
        ].join("\n")
      : `Se o trabalho mudar algo do projeto (o estado, uma convenção, uma decisão), diga na entrega: a pessoa atualiza a pasta de conhecimento.`,
  );
  return partes.join("\n\n");
}

const SITUACAO_NA_CONVERSA: Record<SituacaoNoProjeto, string> = {
  feita: "feita",
  em_andamento: "rodando agora",
  esperando: "esperando a pessoa",
  na_fila: "ainda não rodou",
  rotina: "rotina",
};

/** Uma entrega recente de uma tarefa do projeto, para a conversa (de `entregasDoProjeto`). */
export interface EntregaNoProjeto {
  tarefa: string;
  /** O que a última execução concluída deixou (o texto da saída). */
  texto: string;
  em: string;
}

/**
 * Etapa 48: o que a IA da conversa recebe de um projeto, quando a pessoa conversa na página dele.
 * Como a nota do projeto, mas para responder (sem ferramentas): a visão geral, o estado, as
 * convenções, as decisões (só os títulos), as tarefas com a situação de cada uma, as pendências e
 * as últimas entregas.
 */
export function contextoDoProjeto(p: {
  nome: string;
  pasta: string;
  documentos: readonly DocumentoLido[];
  andamento?: Pick<AndamentoDoProjeto, "tarefas" | "pendencias" | "percentual"> | undefined;
  entregas?: readonly EntregaNoProjeto[] | undefined;
}): string {
  // Sem o título do próprio arquivo ("# Estado atual"): a seção já diz qual é.
  const corpo = (arquivo: string) => {
    const d = p.documentos.find((x) => x.caminho === arquivo);
    return d ? semModelo(lerPropriedades(d.conteudo).corpo.replace(/^\s*#\s+[^\n]*\n+/, "")) : "";
  };
  const partes = [`Projeto: ${p.nome} (pasta ${p.pasta})`];
  const secoes: [string, string, number][] = [
    [DOCUMENTOS_DO_PROJETO.projeto.titulo, DOCUMENTOS_DO_PROJETO.projeto.arquivo, 2000],
    [DOCUMENTOS_DO_PROJETO.estado.titulo, DOCUMENTOS_DO_PROJETO.estado.arquivo, 1500],
    [DOCUMENTOS_DO_PROJETO.convencoes.titulo, DOCUMENTOS_DO_PROJETO.convencoes.arquivo, 800],
  ];
  for (const [titulo, arquivo, limite] of secoes) {
    const texto = corpo(arquivo);
    if (texto) partes.push(`### ${titulo}`, cortarSemAviso(texto, limite));
  }
  const decisoes = p.documentos.filter((d) => d.caminho.startsWith(`${PASTA_DE_DECISOES}/`)).sort((a, b) => (a.caminho < b.caminho ? 1 : -1));
  if (decisoes.length) {
    const titulos = decisoes.slice(0, 10).map((d) => {
      const { propriedades, corpo: c } = lerPropriedades(d.conteudo);
      const titulo = /^#\s+(.+)$/m.exec(c)?.[1]?.trim() ?? d.caminho;
      return `- ${titulo}${propriedades.situacao && propriedades.situacao !== "aceita" ? ` (${propriedades.situacao})` : ""}`;
    });
    if (decisoes.length > 10) titulos.push(`- …e mais ${decisoes.length - 10}`);
    partes.push("### Decisões já tomadas", titulos.join("\n"));
  }
  const tarefas = p.andamento?.tarefas ?? [];
  if (tarefas.length) {
    const linhas = tarefas.slice(0, 20).map((t) => `- ${t.nome}: ${SITUACAO_NA_CONVERSA[t.situacao]}${t.feita_em ? ` (${t.feita_em.slice(0, 10)})` : ""}`);
    if (tarefas.length > 20) linhas.push(`- …e mais ${tarefas.length - 20}`);
    const feito = p.andamento?.percentual != null ? ` (${p.andamento.percentual}% feito)` : "";
    partes.push(`### As tarefas do projeto${feito}`, linhas.join("\n"));
  } else {
    partes.push("### As tarefas do projeto", "(nenhuma ainda)");
  }
  const pendencias = p.andamento?.pendencias ?? [];
  if (pendencias.length) partes.push("### Pendências", pendencias.slice(0, 5).map((x) => `- ${x.tarefa}: ${umaLinha(x.texto, 300)}`).join("\n"));
  const entregas = (p.entregas ?? []).slice(0, 3);
  if (entregas.length) partes.push("### As últimas entregas", entregas.map((e) => `**${e.tarefa}** (${e.em.slice(0, 10)}):\n${cortarSemAviso(e.texto.trim(), 1500)}`).join("\n\n"));
  return partes.join("\n\n");
}

const cortarSemAviso = (texto: string, limite: number) => (texto.length <= limite ? texto : `${texto.slice(0, limite).replace(/\s+\S*$/, "")} […]`);

/** Uma entrega de outra parte, na nota da tarefa: o título da parte e o texto. */
export interface EntregaDaParte {
  parte: string;
  texto: string;
}

const umaLinha = (texto: string, limite: number) => {
  const t = texto.replace(/\s+/g, " ").trim();
  return t.length <= limite ? t : `${t.slice(0, limite).replace(/\s+\S*$/, "")}…`;
};

/**
 * §5.4: o contexto de uma tarefa sem projeto, do mesmo jeito que a nota do projeto, nas instruções
 * (assim chega também às IAs com ferramentas próprias). Só no trabalho dividido, quando outra parte
 * já entregou: a parte de agora pode não ter visto o pedido e não vê o que saiu nos outros ramos.
 * O plano aprovado já vai no pedido de cada etapa ("Roteiro do pedido").
 */
export function notaDaTarefa(t: { nome: string; pedido: string; entregas: readonly EntregaDaParte[] }): string | undefined {
  if (!t.entregas.length) return undefined;
  const corte = t.pedido.search(/^### Arquivo( anexado)?:/m);
  const pedido = (corte >= 0 ? t.pedido.slice(0, corte) : t.pedido).trim();
  const partes = [
    `## A tarefa: ${t.nome}`,
    "Esta tarefa não é de um projeto: o contexto dela fica no hub. Abaixo, o pedido da pessoa e o que as outras partes já entregaram nesta execução, resumidos. O plano que a pessoa aprovou está no seu pedido. Mantenha o trabalho coerente com tudo isso.",
  ];
  if (pedido) partes.push("### O pedido", pedido.length <= 1500 ? pedido : `${pedido.slice(0, 1500).replace(/\s+\S*$/, "")}…`);
  partes.push("### O que as outras partes já entregaram", t.entregas.map((e) => `- ${e.parte}: ${umaLinha(e.texto, 400)}`).join("\n"));
  return partes.join("\n\n");
}

