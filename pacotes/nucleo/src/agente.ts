/**
 * Agente com ferramentas (etapa 3, arquitetura §13): o modelo pede uma ferramenta, quem roda
 * (o hub) confere a permissão e executa, o resultado volta para o modelo, e assim até ele
 * entregar o texto final.
 *
 * Aqui ficam só a lista de ferramentas e o laço, que rodam igual em qualquer lugar. Quem
 * executa de verdade (ler o disco, salvar) é o hub, passado em `executar`. O agente nunca
 * encosta no sistema: ele só pede (D20, arquitetura §3).
 */
import { z } from "zod";
import {
  type Buscar,
  type ChamadaDoModelo,
  conversar,
  ErroMotor,
  type FerramentaParaModelo,
  gerarTexto,
  type MensagemChat,
  type Provedor,
} from "./ia";

/** ler = só olha; escrever = cria ou muda arquivo; executar = roda comando; externo = fala com outro serviço. */
export type Acesso = "ler" | "escrever" | "executar" | "externo";

export interface Ferramenta<T extends z.ZodType = z.ZodType> {
  id: string;
  /** Rótulo para a tela ("Ler arquivo"). */
  nome: string;
  /** O que a ferramenta faz, para o modelo. */
  descricao: string;
  acesso: Acesso;
  entrada: T;
  /** JSON Schema pronto (ferramentas de servidores MCP, etapa 8); sem ele, vem da `entrada`. */
  esquema?: Record<string, unknown>;
}

const caminho = z
  .string()
  .trim()
  .min(1, "diga o caminho")
  .describe("Caminho do arquivo ou pasta. Pode ser relativo à primeira pasta autorizada, ou começar com ~/");

export const FERRAMENTAS = {
  ler_arquivo: {
    id: "ler_arquivo",
    nome: "Ler arquivo",
    descricao:
      "Lê um arquivo do computador e devolve o texto. Entende Word (.docx), Excel (.xlsx), PDF, texto, CSV, JSON, HTML e e-mail (.eml). Arquivos anexados ao pedido já estão no material: não precisa ler.",
    acesso: "ler",
    entrada: z.object({ caminho }),
  },
  listar_pasta: {
    id: "listar_pasta",
    nome: "Listar pasta",
    descricao: "Lista os arquivos e subpastas de uma pasta, com tamanho e data. Use para achar o arquivo certo antes de ler.",
    acesso: "ler",
    entrada: z.object({ caminho: caminho.optional() }),
  },
  salvar_arquivo: {
    id: "salvar_arquivo",
    nome: "Salvar arquivo",
    descricao:
      "Salva um arquivo no computador. Pela extensão: .docx vira documento do Word e .pdf vira PDF (escreva em Markdown), .xlsx vira planilha (escreva tabelas em Markdown), .md/.txt/.csv/.json ficam como texto. Para guardar nos Resultados da tarefa (a pasta que a pessoa vê no app), comece o caminho com Resultados/ (ex.: Resultados/Reports/report.pdf); lá nada é sobrescrito. No PDF, os gráficos do fazer_grafico entram pela linha ![título](Resultados/graficos/...svg). Não sobrescreva sem precisar.",
    acesso: "escrever",
    entrada: z.object({
      caminho,
      conteudo: z.string().min(1, "o conteúdo está vazio").describe("O conteúdo do arquivo (Markdown para .docx, .pdf e .xlsx)."),
      formato: z
        .enum(["documento", "apresentacao"])
        .optional()
        .describe("Só no .pdf: documento (padrão, A4 em pé) ou apresentacao (páginas deitadas, um slide por título # ou ##, ou por linha ---)."),
    }),
  },
  consultar_dados: {
    id: "consultar_dados",
    nome: "Consultar dados (SQL)",
    descricao:
      "Abre uma planilha (.xlsx), CSV ou tabela (do computador, anexada ao pedido, pelo nome, ou do Google Drive, pelo link) e responde perguntas com SQL, sem trazer o arquivo inteiro. Lê o arquivo de novo a cada uso (os dados de hoje). Sem sql, mostra as tabelas, as colunas e as primeiras linhas; com sql (só SELECT, no dialeto do SQLite), devolve o resultado (até 200 linhas). Valores como R$ 1.234,56 e 12% viram números.",
    acesso: "ler",
    entrada: z.object({
      caminho,
      sql: z.string().trim().optional().describe("A consulta (SELECT ...). Deixe vazio para ver as tabelas e colunas primeiro."),
    }),
  },
  fazer_grafico: {
    id: "fazer_grafico",
    nome: "Fazer gráfico",
    descricao:
      "Desenha um gráfico (barras, linhas ou pizza) com os números calculados pelo hub, e não à mão: passe a planilha (caminho, como no consultar_dados) e uma consulta sql em que a primeira coluna são os nomes (semana, mês, categoria) e as outras, os números (uma por série). Sem planilha, passe a tabela pronta em Markdown. O gráfico fica nos Resultados da tarefa; a resposta traz a linha para pôr no PDF e a tabela com os números do gráfico.",
    acesso: "ler",
    entrada: z.object({
      tipo: z.enum(["barras", "linhas", "pizza"]).describe("barras: comparar itens; linhas: ao longo do tempo; pizza: partes de um todo (até 6 fatias)."),
      titulo: z.string().trim().min(1, "dê um título ao gráfico").describe('O título, como "Vendas por semana (R$)".'),
      caminho: caminho.optional(),
      sql: z.string().trim().optional().describe("A consulta (SELECT nome, SUM(valor) ... GROUP BY ...). Use consultar_dados antes para ver as colunas."),
      tabela: z.string().optional().describe("A tabela em Markdown, quando não houver planilha (| nome | número |)."),
    }),
  },
  buscar_web: {
    id: "buscar_web",
    nome: "Buscar na web",
    descricao: "Busca na internet e devolve os resultados mais relevantes, com título, endereço e um trecho de cada. Use para informações atuais; depois, ler_pagina para ler uma fonte inteira.",
    acesso: "externo",
    entrada: z.object({ consulta: z.string().trim().min(2, "escreva o que buscar").describe("O que buscar, como você digitaria num buscador.") }),
  },
  ler_pagina: {
    id: "ler_pagina",
    nome: "Ler página da web",
    descricao: "Abre um endereço da web (http ou https) e devolve o texto da página. Cite a fonte no resultado.",
    acesso: "externo",
    entrada: z.object({ url: z.string().trim().url("use um endereço completo, com https://").describe("O endereço completo da página.") }),
  },
  ler_codigo: {
    id: "ler_codigo",
    nome: "Ler código",
    descricao: "Lê um arquivo de código (ou qualquer texto) com o número de cada linha. Use de/ate para um trecho de arquivos grandes.",
    acesso: "ler",
    entrada: z.object({
      caminho,
      de: z.number().int().positive().optional().describe("Primeira linha (opcional)."),
      ate: z.number().int().positive().optional().describe("Última linha (opcional)."),
    }),
  },
  buscar_codigo: {
    id: "buscar_codigo",
    nome: "Buscar no código",
    descricao: "Procura um texto ou expressão regular nos arquivos de uma pasta (ignora node_modules, .git e builds). Devolve arquivo:linha: trecho.",
    acesso: "ler",
    entrada: z.object({
      padrao: z.string().min(1, "diga o que procurar").describe("Texto ou expressão regular."),
      caminho: caminho.optional(),
      arquivos: z.string().optional().describe('Filtro de nome, como "*.ts" ou "*.py" (opcional).'),
    }),
  },
  editar_codigo: {
    id: "editar_codigo",
    nome: "Editar código",
    descricao:
      "Troca um trecho exato de um arquivo por outro e devolve o diff. O trecho de procurar precisa aparecer uma vez só (inclua linhas em volta se precisar). Com procurar vazio, cria o arquivo com o conteúdo de trocar.",
    acesso: "escrever",
    entrada: z.object({
      caminho,
      procurar: z.string().describe("O trecho exato que existe hoje (vazio para criar arquivo novo)."),
      trocar: z.string().describe("O trecho novo."),
    }),
  },
  terminal: {
    id: "terminal",
    nome: "Terminal",
    descricao:
      "Roda um comando na pasta do projeto (testes, build, lint, scripts) e devolve a saída. Comandos que só leem ou testam rodam direto; os outros pedem permissão; os perigosos são bloqueados.",
    acesso: "executar",
    entrada: z.object({
      comando: z.string().trim().min(1, "diga o comando").describe('O comando, como "npm test".'),
      pasta: caminho.optional(),
    }),
  },
  git: {
    id: "git",
    nome: "Git",
    descricao:
      "Git do projeto: status, diff, log, branch (lista), criar_branch (nome) e commit (mensagem; sempre pede aprovação, com o diff). Push e merge ficam com a pessoa.",
    acesso: "executar",
    entrada: z.object({
      acao: z.enum(["status", "diff", "log", "branch", "criar_branch", "commit"]),
      nome: z.string().trim().optional().describe("Nome da branch (criar_branch)."),
      mensagem: z.string().trim().optional().describe("Mensagem do commit."),
      pasta: caminho.optional(),
    }),
  },
  enviar_email: {
    id: "enviar_email",
    nome: "Enviar e-mail",
    descricao:
      "Envia um e-mail pela conta da pessoa (sempre com a aprovação dela, que vê a mensagem antes). Anexos: o nome de um arquivo anexado ao pedido (vai o original) ou o caminho de um arquivo do computador.",
    acesso: "externo",
    entrada: z.object({
      para: z.string().trim().min(3, "diga para quem").describe("E-mail de quem recebe (vários separados por vírgula)."),
      assunto: z.string().trim().min(1, "escreva o assunto"),
      corpo: z.string().trim().min(1, "escreva a mensagem"),
      anexos: z
        .array(z.string().trim())
        .optional()
        .describe("Arquivos para anexar (opcional): o nome exato de um arquivo anexado ao pedido, ou o caminho de um arquivo do computador."),
    }),
  },
  github: {
    id: "github",
    nome: "GitHub",
    descricao:
      "GitHub da pessoa: repos (lista), issues e pulls (de um repo), ler_issue, criar_issue, comentar e criar_pr. Criar e comentar pedem aprovação. O PR precisa que a branch já esteja no GitHub (o push é com a pessoa).",
    acesso: "externo",
    entrada: z.object({
      acao: z.enum(["repos", "issues", "ler_issue", "pulls", "criar_issue", "comentar", "criar_pr"]),
      repo: z.string().trim().optional().describe("dono/nome, como gabriel/hubagentes."),
      numero: z.number().int().positive().optional().describe("Número da issue ou do PR."),
      titulo: z.string().trim().optional(),
      texto: z.string().trim().optional().describe("Corpo da issue, do comentário ou do PR."),
      branch: z.string().trim().optional().describe("Branch do PR (já no GitHub)."),
      base: z.string().trim().optional().describe("Branch de destino do PR (padrão: main)."),
    }),
  },
} satisfies Record<string, Ferramenta>;

export type IdFerramenta = keyof typeof FERRAMENTAS;

/**
 * Delegação por capacidade (etapa 5, arquitetura §7.2): a parte pede uma capacidade, não uma IA;
 * o hub acha a receita que oferece e roda o pedido. Quem ajuda não pode pedir ajuda de novo.
 */
export const PEDIR_AJUDA: Ferramenta = {
  id: "pedir_ajuda",
  nome: "Pedir ajuda a outra IA",
  descricao:
    "Pede a outra IA uma parte do trabalho que não é desta etapa (por exemplo, dados.analise para números, pesquisa.web para buscar informações). Diga a capacidade e exatamente o que precisa; a resposta volta para você continuar.",
  acesso: "externo",
  entrada: z.object({
    capacidade: z.string().trim().min(1, "diga a capacidade").describe("A capacidade de que você precisa, como dados.analise ou pesquisa.web."),
    pedido: z.string().trim().min(1, "diga o que precisa").describe("O que a outra IA deve fazer, com o contexto necessário."),
  }),
};

/**
 * Etapa 15: registrar na pasta de conhecimento do projeto. Só aparece nas tarefas de um projeto.
 * O estado muda na hora; o resto vira proposta que a pessoa aceita (D54, D55).
 */
export const ATUALIZAR_PROJETO: Ferramenta = {
  id: "atualizar_projeto",
  nome: "Atualizar o projeto",
  descricao:
    "Registra na pasta de conhecimento do projeto (.hubagentes). documento: estado (o ESTADO_ATUAL.md: em andamento, bloqueios, próximos passos; muda na hora), projeto (o PROJETO.md), convencoes (o CONVENCOES.md) ou decisao (uma decisão nova, com titulo). Projeto, convenções e decisões viram uma proposta que a pessoa aceita ou descarta. Mande o documento inteiro em Markdown, sem as propriedades do topo.",
  acesso: "escrever",
  entrada: z.object({
    documento: z.enum(["estado", "projeto", "convencoes", "decisao"]),
    conteudo: z.string().trim().min(1, "o conteúdo está vazio").describe("O documento inteiro, em Markdown."),
    titulo: z.string().trim().optional().describe("O título da decisão (só para decisao)."),
    motivo: z.string().trim().optional().describe("Por que mudar, em uma frase: a pessoa vê junto da proposta."),
  }),
};

/** Etapa 16: procurar no histórico do projeto (entregas, pedidos, notas e documentos). */
export const BUSCAR_NO_PROJETO: Ferramenta = {
  id: "buscar_no_projeto",
  nome: "Buscar no projeto",
  descricao:
    "Procura no histórico do projeto: as entregas e os pedidos das tarefas dele, as notas e os documentos da pasta de conhecimento (decisões, convenções). Devolve os trechos que combinam, com de onde vieram. Use para achar o que já foi decidido ou feito antes.",
  acesso: "ler",
  entrada: z.object({ consulta: z.string().trim().min(2, "escreva o que procurar").describe("Palavras para procurar, como numa busca.") }),
};

/**
 * Etapa 11: carregar o passo a passo de uma skill do agente, ou um arquivo de apoio dela. Só
 * aparece para quem tem skills; não toca em nada fora do hub.
 */
export const USAR_SKILL: Ferramenta = {
  id: "usar_skill",
  nome: "Usar uma skill",
  descricao:
    "Carrega o passo a passo de uma das suas skills (listadas nas suas instruções), ou um arquivo de apoio dela. Use antes de começar a parte da etapa que combina com a skill, e siga o que ela disser.",
  acesso: "ler",
  entrada: z.object({
    nome: z.string().trim().min(1, "diga o nome da skill").describe("O nome da skill, como pesquisa-com-fontes."),
    arquivo: z.string().trim().optional().describe("Um arquivo de apoio da skill (opcional), como modelos.md."),
  }),
};

/** Ferramentas que os cargos já pedem e que chegam nas próximas etapas do roteiro. */
export const FERRAMENTAS_PREVISTAS: Readonly<Record<string, { nome: string; quando: string }>> = {
  python: { nome: "Python", quando: "depois (D29)" },
};

/** JSON Schema simples (sem $schema e sem extras que alguns provedores recusam). */
function esquemaParaModelo(entrada: z.ZodType): Record<string, unknown> {
  const { $schema: _s, ...esquema } = z.toJSONSchema(entrada, { target: "draft-7" }) as Record<string, unknown>;
  const limpar = (no: unknown): unknown => {
    if (Array.isArray(no)) return no.map(limpar);
    if (!no || typeof no !== "object") return no;
    return Object.fromEntries(
      Object.entries(no as Record<string, unknown>)
        .filter(([k]) => k !== "additionalProperties")
        .map(([k, v]) => [k, limpar(v)]),
    );
  };
  return limpar(esquema) as Record<string, unknown>;
}

export function paraOModelo(ferramenta: Ferramenta): FerramentaParaModelo {
  return {
    type: "function",
    function: {
      name: ferramenta.id,
      description: ferramenta.descricao,
      parameters: ferramenta.esquema ?? esquemaParaModelo(ferramenta.entrada),
    },
  };
}

/** As ferramentas que o agente pode usar agora: as do cargo que já existem. */
export function ferramentasDoCargo(ids: readonly string[]): Ferramenta[] {
  return ids.flatMap((id) => (id in FERRAMENTAS ? [FERRAMENTAS[id as IdFerramenta] as Ferramenta] : []));
}

/** Um uso de ferramenta, para o registro e para a tela. */
export interface UsoDeFerramenta {
  ferramenta: string;
  argumentos: Record<string, unknown>;
  /** O que voltou para o modelo (resumido no registro). */
  resultado: string;
  ok: boolean;
}

export interface OpcoesAgente {
  provedor: Provedor;
  chave: string;
  modelo: string;
  instrucoes: string;
  pedido: string;
  ferramentas: readonly Ferramenta[];
  /**
   * Executa a ferramenta (o hub confere a permissão aqui dentro). Devolve o texto para o
   * modelo. Erro lançado vira "Erro: ..." para o modelo, que pode tentar outro caminho.
   */
  executar: (id: string, argumentos: Record<string, unknown>) => Promise<string>;
  /** Avisa a cada passo: o modelo está pensando, ou uma ferramenta vai rodar. */
  aoMudar?: (fase: { tipo: "pensando" } | { tipo: "ferramenta"; id: string; argumentos: Record<string, unknown> }) => void;
  sinal?: AbortSignal;
  buscar?: Buscar;
  /** Streaming: cada pedaço do texto que o modelo está escrevendo (a cada volta recomeça). */
  aoTexto?: (pedaco: string) => void;
  /** Máximo de voltas com ferramentas antes de pedir a entrega (padrão 8). */
  voltas?: number;
}

export interface ResultadoAgente {
  texto: string;
  modelo: string;
  ms: number;
  usos: UsoDeFerramenta[];
  /** Tokens somados de todas as voltas, e quantas chamadas ao modelo (etapa 4). */
  tokens: { entrada: number; saida: number; chamadas: number };
  /** O modelo não aceitou ferramentas: a etapa foi feita só com texto. */
  semFerramentas?: boolean;
}

/** O modelo não sabe usar ferramentas (cada provedor diz de um jeito). */
const naoSuportaFerramentas = (erro: unknown) =>
  erro instanceof ErroMotor &&
  (erro.status === 400 || erro.status === 404 || erro.status === 422) &&
  /tool|function.?call|function_call|does not support/i.test(erro.message);

/** Resultado grande demais estoura o modelo: corta, avisando. */
const LIMITE_RESULTADO = 60_000;
const cortar = (texto: string) =>
  texto.length > LIMITE_RESULTADO
    ? `${texto.slice(0, LIMITE_RESULTADO)}\n\n[cortado: o resto tem ${texto.length - LIMITE_RESULTADO} caracteres]`
    : texto;

/**
 * Roda a etapa com ferramentas. Sem ferramentas na lista, é uma chamada simples.
 * Se o modelo não aceitar ferramentas, faz a etapa só com texto e avisa (`semFerramentas`).
 */
export async function rodarAgente(op: OpcoesAgente): Promise<ResultadoAgente> {
  const inicio = Date.now();
  const opcoes = {
    ...(op.sinal ? { sinal: op.sinal } : {}),
    ...(op.buscar ? { buscar: op.buscar } : {}),
    ...(op.aoTexto ? { aoTexto: op.aoTexto } : {}),
  };
  const tokens = { entrada: 0, saida: 0, chamadas: 0 };
  const somar = (uso?: { entrada: number; saida: number }) => {
    tokens.chamadas++;
    tokens.entrada += uso?.entrada ?? 0;
    tokens.saida += uso?.saida ?? 0;
  };
  if (!op.ferramentas.length) {
    op.aoMudar?.({ tipo: "pensando" });
    const r = await gerarTexto(op.provedor, op.chave, op.modelo, op.instrucoes, op.pedido, opcoes);
    somar(r.uso);
    return { texto: r.texto, modelo: r.modelo, ms: r.ms, usos: [], tokens };
  }

  const oferecidas = op.ferramentas.map(paraOModelo);
  const porId = new Map(op.ferramentas.map((f) => [f.id, f]));
  const mensagens: MensagemChat[] = [
    { role: "system", content: op.instrucoes },
    { role: "user", content: op.pedido },
  ];
  const usos: UsoDeFerramenta[] = [];
  let modelo = op.modelo;

  for (let volta = 1; volta <= (op.voltas ?? 8); volta++) {
    op.aoMudar?.({ tipo: "pensando" });
    let resposta: Awaited<ReturnType<typeof conversar>>;
    try {
      resposta = await conversar(op.provedor, op.chave, op.modelo, mensagens, { ...opcoes, ferramentas: oferecidas });
    } catch (erro) {
      if (volta === 1 && naoSuportaFerramentas(erro)) {
        const r = await gerarTexto(op.provedor, op.chave, op.modelo, op.instrucoes, op.pedido, opcoes);
        somar(r.uso);
        return { texto: r.texto, modelo: r.modelo, ms: r.ms, usos: [], tokens, semFerramentas: true };
      }
      throw erro;
    }
    modelo = resposta.modelo;
    somar(resposta.uso);
    if (!resposta.chamadas.length) {
      if (!resposta.texto) {
        throw new ErroMotor("resposta", "O modelo respondeu vazio.", undefined, { texto: "Tente de novo ou troque o modelo." });
      }
      return { texto: resposta.texto, modelo, ms: Date.now() - inicio, usos, tokens };
    }
    mensagens.push({ role: "assistant", content: resposta.texto || null, tool_calls: resposta.chamadas });
    for (const chamada of resposta.chamadas) {
      mensagens.push({ role: "tool", tool_call_id: chamada.id, content: await usar(chamada) });
    }
  }

  // Voltas demais: pede a entrega com o que já tem, sem mais ferramentas.
  op.aoMudar?.({ tipo: "pensando" });
  mensagens.push({ role: "user", content: "Chega de ferramentas: entregue agora o resultado da etapa com o que você já tem." });
  const final = await conversar(op.provedor, op.chave, op.modelo, mensagens, opcoes);
  somar(final.uso);
  if (!final.texto) throw new ErroMotor("resposta", "O modelo não entregou depois de usar as ferramentas.");
  return { texto: final.texto, modelo: final.modelo, ms: Date.now() - inicio, usos, tokens };

  async function usar(chamada: ChamadaDoModelo): Promise<string> {
    const ferramenta = porId.get(chamada.function.name);
    let argumentos: Record<string, unknown> = {};
    try {
      argumentos = JSON.parse(chamada.function.arguments || "{}") as Record<string, unknown>;
    } catch {
      return registrarUso(chamada.function.name, {}, "Erro: os argumentos não são um JSON válido. Tente de novo.", false);
    }
    if (!ferramenta) {
      return registrarUso(chamada.function.name, argumentos, `Erro: a ferramenta "${chamada.function.name}" não existe aqui.`, false);
    }
    const valido = ferramenta.entrada.safeParse(argumentos);
    if (!valido.success) {
      const problema = valido.error.issues.map((i) => `${i.path.join(".") || "entrada"}: ${i.message}`).join("; ");
      return registrarUso(ferramenta.id, argumentos, `Erro: ${problema}.`, false);
    }
    op.aoMudar?.({ tipo: "ferramenta", id: ferramenta.id, argumentos: valido.data as Record<string, unknown> });
    try {
      const resultado = await op.executar(ferramenta.id, valido.data as Record<string, unknown>);
      return registrarUso(ferramenta.id, valido.data as Record<string, unknown>, cortar(resultado), true);
    } catch (erro) {
      if (op.sinal?.aborted) throw erro;
      return registrarUso(ferramenta.id, valido.data as Record<string, unknown>, `Erro: ${erro instanceof Error ? erro.message : String(erro)}`, false);
    }
  }

  function registrarUso(ferramenta: string, argumentos: Record<string, unknown>, resultado: string, ok: boolean): string {
    usos.push({ ferramenta, argumentos, resultado, ok });
    return resultado;
  }
}
