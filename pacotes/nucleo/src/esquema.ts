/**
 * Formato dos dados do hub. Cada esquema serve para duas coisas:
 *   1. validar o que vem de fora (YAML de cargo, Planta salva pelo HUD, execução salva pelo servidor);
 *   2. gerar o tipo TypeScript com z.infer, para o código e os dados nunca divergirem.
 *
 * Convenção: campos de DADOS (o que vai para arquivo) usam snake_case (sabe_fazer, agente_id),
 * porque são editados à mão e trafegam entre HUD, servidor MCP e IAs. Funções e variáveis usam camelCase.
 */
import { z } from "zod";

// Mensagens de validação em português.
z.config(z.locales.pt());

// O cargo (agente) e os tipos básicos vêm dos contratos do HPS (D34): o mesmo esquema para os
// agentes nativos e os de fora.
import { Arquetipo, Autonomia, Formalidade, identificador, Pergunta, Personagem, texto } from "@hubagentes/contratos";

export { Arquetipo, Autonomia, Formalidade, Pergunta, Personagem };

// ───────────────────────────── Caderno da empresa (regras de negócio do usuário) ─────────────────────

/** "regra" orienta; "nunca" vira limite, junto com os limites do cargo. */
export const Regra = z.strictObject({
  tipo: z.enum(["regra", "nunca"]).default("regra"),
  texto,
});
export type Regra = z.infer<typeof Regra>;

// ───────────────────────────── IA que faz as etapas (D11, D25) ──────────────────────────────────

/**
 * Provedores de IA que fazem as etapas, com a conta do usuário. A chave nunca fica aqui: no
 * hub, ela vai para o cofre do sistema; sem o hub, fica no navegador (D25).
 */
export const ProvedorMotor = z.enum(["openrouter", "gemini", "groq", "github", "mistral", "ollama", "openai", "codex", "claude", "claude_code", "antigravity"]);
export type ProvedorMotor = z.infer<typeof ProvedorMotor>;

export const Motor = z.strictObject({
  provedor: ProvedorMotor,
  modelo: texto,
  /** Só na IA da equipe (etapa 4): cada agente usa um modelo do perfil do cargo, desta mesma IA. */
  por_perfil: z.boolean().optional(),
});
export type Motor = z.infer<typeof Motor>;

/**
 * Etapa 30 (wireframe v0.2, §6 e §8): os serviços que as ferramentas usam. Cada um fica em
 * automático (segue dentro das permissões que a pessoa deu), manual (prepara e espera a pessoa
 * aprovar cada uso) ou bloqueado (os agentes nem recebem as ferramentas dele). Vale o mais
 * restrito entre a equipe, o agente e a tarefa (servicos.ts).
 */
export const Servico = z.enum(["arquivos", "web", "email", "agenda", "drive", "terminal", "git", "mcp", "colegas"]);
export type Servico = z.infer<typeof Servico>;
export const ModoDoServico = z.enum(["automatico", "manual", "bloqueado"]);
export type ModoDoServico = z.infer<typeof ModoDoServico>;
export const ModosDosServicos = z.partialRecord(Servico, ModoDoServico);
export type ModosDosServicos = z.infer<typeof ModosDosServicos>;

/**
 * Política de orquestração (D38): limites que o hub respeita ao dividir o trabalho. Explicada em
 * politica.ts; aqui só o formato, com os padrões no que não foi ajustado.
 */
const inteiro = (min: number, max: number, padrao: number) => z.number().int().min(min).max(max).catch(padrao).default(padrao);
export const Politica = z.strictObject({
  simultaneas: z
    .strictObject({
      local: inteiro(1, 4, 1),
      nuvem: inteiro(1, 6, 3),
      assinatura: inteiro(1, 3, 1),
    })
    .default({ local: 1, nuvem: 3, assinatura: 1 }),
  // D44: o perfil inicial do roteiro de conectores v0.2 (3 níveis de ajuda, 2 tentativas a mais,
  // até 4 agentes ao mesmo tempo por tarefa). Tudo ajustável em Avançado.
  profundidade: inteiro(0, 3, 3),
  ajudas: inteiro(0, 5, 2),
  tentativas: inteiro(0, 3, 2),
  agentes_por_tarefa: inteiro(1, 8, 4),
  revisao_externa: z.boolean().catch(true).default(true),
  orcamento_tokens: inteiro(0, 10_000_000, 0),
  /** D40: quando a IA de um agente falha (limite, fora do ar), a IA da equipe assume a etapa. */
  reserva: z.boolean().catch(true).default(true),
  /** Etapa 21: a revisão do Hex usa uma IA diferente das que fizeram o trabalho (quando há outra conectada). */
  revisao_independente: z.boolean().catch(false).default(false),
  /**
   * Etapa 17: o contexto do Ollama da pessoa, em tokens (o hub não consegue mudar pelo endereço
   * compatível com a OpenAI). Quem aumentou no app do Ollama informa aqui; o padrão é o dele.
   */
  contexto_ollama: inteiro(2_048, 262_144, 4_096),
  /** Etapa 18: minutos que uma execução pode levar (0 = sem limite). Passou, as próximas etapas param. */
  tempo_execucao: inteiro(0, 1_440, 0),
  /** Etapa 18: voltas com ferramentas por etapa (nas IAs pela API e no Ollama). */
  turnos_etapa: inteiro(2, 30, 8),
  /**
   * Etapa 22: quantas vezes a revisão do Hex devolve o trabalho sozinha, com as notas dela, antes
   * de perguntar à pessoa. 0 = pergunta já na primeira vez.
   */
  voltas_revisao: inteiro(0, 3, 2),
  /**
   * Etapa 27: quem escolhe a IA das etapas sem IA própria. "automatica": a IA da equipe, ou outra
   * conectada que combine claramente mais com a etapa (código, imagens, material longo).
   * "equipe": sempre a IA da equipe, como antes.
   */
  escolha_ia: z.enum(["automatica", "equipe"]).catch("automatica").default("automatica"),
  /**
   * Etapa 27 (D68): quantas execuções anteriores a conversa lembra (0 = nenhuma). As duas mais
   * recentes vão inteiras; as outras, resumidas, com um teto de uns 5,5 mil tokens no total.
   */
  conversa_execucoes: inteiro(0, 10, 10),
  /** Etapa 30: o padrão da equipe para cada serviço (sem nada: automático). */
  servicos: ModosDosServicos.catch({}).default({}),
});
export type Politica = z.infer<typeof Politica>;

export const Caderno = z.strictObject({
  /** Opcional (D17): sem nome, as instruções só não dizem "da empresa X". */
  empresa: z.string().trim().default(""),
  sobre: z.string().trim().default(""),
  pontos_chave: z.array(texto).default([]),
  regras: z.array(Regra).default([]),
  glossario: z.array(z.strictObject({ termo: texto, significado: texto })).default([]),
  /** Documentos já convertidos para texto (tabela de preços, políticas...). */
  documentos: z.array(z.strictObject({ titulo: texto, conteudo: texto })).default([]),
  /** A IA da equipe (D25): quem não tem uma IA própria trabalha com esta. */
  motor_padrao: Motor.optional(),
  /** Os limites da orquestração (D38). Sem nada, valem os padrões. */
  politica: Politica.optional(),
});
export type Caderno = z.infer<typeof Caderno>;

// ───────────────────────────── Agente (cargo + ajustes do usuário) ──────────────────────────────────

export const Agente = z.strictObject({
  id: identificador,
  /** id do arquétipo no catálogo. */
  arquetipo: identificador,
  nome: texto,
  /**
   * A IA deste agente (D25). Sem nada: usa a IA da equipe (`caderno.motor_padrao`).
   * "manual": nunca usa IA sozinho; a etapa espera a pessoa ou a IA conectada por MCP.
   */
  motor: z.union([Motor, z.literal("manual")]).optional(),
  tom: z
    .strictObject({
      formalidade: Formalidade.optional(),
      observacao: texto.optional(),
    })
    .default({}),
  /** Respostas às perguntas do cargo: { id_da_pergunta: resposta }. */
  respostas: z.record(z.string(), z.string()).default({}),
  regras: z.array(Regra).default([]),
  /** Etapa 18: a autonomia que a pessoa escolheu para este agente. Sem nada: a do cargo (assistido). */
  autonomia: Autonomia.optional(),
  /** Etapa 30: o que este agente usa de cada serviço. Só restringe o padrão da equipe. */
  servicos: ModosDosServicos.optional(),
  /**
   * Etapa 11: as skills que a pessoa mudou neste agente: `fora` desliga uma do cargo, `extras`
   * liga uma instalada que o cargo não usa. Sem nada: as do cargo.
   */
  skills: z
    .strictObject({
      fora: z.array(identificador).max(50).optional(),
      extras: z.array(identificador).max(50).optional(),
    })
    .optional(),
});
export type Agente = z.infer<typeof Agente>;

// ───────────────────────────── Fluxo (o canvas) ─────────────────────────────────────────────────────

const Posicao = z.strictObject({ x: z.number(), y: z.number() });

/** O que o usuário entrega no começo (e-mails colados, uma planilha em texto...). */
export const NoEntrada = z.strictObject({
  id: identificador,
  tipo: z.literal("entrada"),
  rotulo: texto,
  descricao: texto.optional(),
  posicao: Posicao.optional(),
});

/**
 * Um agente da equipe fazendo uma etapa. O mesmo agente pode aparecer em vários blocos.
 * `tarefa` vazia = o trabalho de sempre do cargo (tarefa_padrao); escrita = instrução específica.
 */
export const NoAgente = z.strictObject({
  id: identificador,
  tipo: z.literal("agente"),
  agente_id: identificador,
  tarefa: z.string().trim().default(""),
  /** Etapa 21: a IA desta etapa (planejar com uma, fazer com outra). Sem nada: a do agente. */
  motor: Motor.optional(),
  /**
   * Etapa 30: as ferramentas que esta etapa não recebe (o id, ou o começo dele: "google__gmail"
   * tira todas as do Gmail; "mcp" as de outros servidores). Só restringe o que o cargo dá.
   */
  ferramentas_fora: z.array(texto).max(60).optional(),
  /**
   * Etapa 26: a mesma etapa em 2 ou 3 IAs, ao mesmo tempo, e o Hex escolhe a melhor versão. Cada
   * IA só lê e pesquisa (nada é salvo nem enviado duas vezes). Vale quando a execução começa.
   */
  varias_ias: z.array(Motor).min(2).max(3).optional(),
  /** Etapa 26 (só na execução): este bloco é a versão `n` de `total` do bloco `de`. */
  versao_de: z.strictObject({ de: identificador, n: z.number().int().min(1).max(3), total: z.number().int().min(2).max(3) }).optional(),
  /** Etapa 26 (só na execução): este bloco compara as versões e entrega a escolhida. */
  escolhe: z.boolean().optional(),
  posicao: Posicao.optional(),
});
export type NoAgente = z.infer<typeof NoAgente>;

/** Ponto de parada: o usuário aprova ou pede ajuste do que o agente anterior entregou. */
export const NoAprovacao = z.strictObject({
  id: identificador,
  tipo: z.literal("aprovacao"),
  rotulo: texto.default("Aprovação"),
  posicao: Posicao.optional(),
});

/** Fim do fluxo: o entregável final. */
export const NoSaida = z.strictObject({
  id: identificador,
  tipo: z.literal("saida"),
  rotulo: texto,
  formato: z.enum(["texto", "email", "planilha", "documento"]).default("texto"),
  /** Para quem mandar o resultado por e-mail (vira um rascunho com o arquivo anexado). */
  enviar_para: z.string().trim().optional(),
  posicao: Posicao.optional(),
});

export const No = z.discriminatedUnion("tipo", [NoEntrada, NoAgente, NoAprovacao, NoSaida]);
export type No = z.infer<typeof No>;

export const Ligacao = z.strictObject({ de: identificador, para: identificador });
export type Ligacao = z.infer<typeof Ligacao>;

// ───────────────────────────── Planta (tudo o que o HUD salva) ──────────────────────────────────────

/** O desenho do canvas: blocos e ligações. */
export const Fluxo = z.strictObject({
  nos: z.array(No),
  ligacoes: z.array(Ligacao),
});
export type Fluxo = z.infer<typeof Fluxo>;

/**
 * Tudo o que uma execução precisa, num pacote só: caderno, agentes e fluxo.
 * No HUD, a Planta é montada na hora a partir do espaço de trabalho e de uma tarefa.
 */
export const Planta = z.strictObject({
  versao: z.literal(1),
  nome: texto,
  caderno: Caderno,
  agentes: z.array(Agente),
  fluxo: Fluxo,
});
export type Planta = z.infer<typeof Planta>;

// ───────────────────────────── Agendamento ─────────────────────────────────────────────────────────

/** Na mesma ordem de Date.getDay(): 0 = domingo. */
export const DIAS_DA_SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sab"] as const;
export const DiaSemana = z.enum(DIAS_DA_SEMANA);
export type DiaSemana = z.infer<typeof DiaSemana>;

const Hora = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "use o formato HH:MM, ex.: 08:00");
const Data = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "use o formato AAAA-MM-DD");

/**
 * Quando a tarefa roda. Pensado para quem não conhece cron:
 * - manual: só quando o usuário mandar;
 * - semanal: nos dias marcados, num horário (todos os dias = "todo dia");
 * - mensal: num dia do mês (dia 31 em mês curto = último dia do mês);
 * - uma_vez: numa data e hora.
 */
export const Agendamento = z.discriminatedUnion("tipo", [
  z.strictObject({ tipo: z.literal("manual") }),
  z.strictObject({
    tipo: z.literal("semanal"),
    dias: z.array(DiaSemana).min(1, "escolha pelo menos um dia"),
    hora: Hora,
  }),
  z.strictObject({ tipo: z.literal("mensal"), dia: z.number().int().min(1).max(31), hora: Hora }),
  z.strictObject({ tipo: z.literal("uma_vez"), data: Data, hora: Hora }),
]);
export type Agendamento = z.infer<typeof Agendamento>;

// ───────────────────────────── Roteiro do pedido (D37) ────────────────────────────────────────────

/**
 * Uma etapa do roteiro: "fazer" (o trabalho) ou "enviar_email" (mandar para alguém). Para o
 * envio, `para` traz os endereços (só os que estão no pedido) e `anexar` os anexos originais.
 */
export const EtapaDoRoteiro = z.strictObject({
  /** "revisar": a revisão do Hex que o hub põe antes de algo sair (D38). */
  tipo: z.enum(["fazer", "enviar_email", "revisar"]),
  descricao: texto,
  para: z.array(z.string()).default([]),
  anexar: z.array(z.string()).default([]),
  /** Quem faz (D38): o id do cargo. Sem nada: quem a pessoa escolheu. */
  cargo: identificador.optional(),
  /** Os números (1, 2...) das etapas cujo resultado esta usa (D38). Sem nada: a anterior. */
  depende_de: z.array(z.number().int().min(1).max(8)).optional(),
  /** Posta pelo hub (a revisão obrigatória da política), não pela pessoa nem pela IA. */
  automatica: z.boolean().optional(),
  /** Etapa 21: a IA desta etapa, escolhida pela pessoa (o hub sugere). Sem nada: a do agente. */
  motor: Motor.optional(),
});
export type EtapaDoRoteiro = z.infer<typeof EtapaDoRoteiro>;

/**
 * O roteiro de um pedido (D37): como o hub entendeu o que foi pedido, em etapas, e quando.
 * A pessoa confere e confirma antes de começar; o agente trabalha seguindo o roteiro; o hub
 * confere no fim se cada etapa foi feita.
 */
export const Roteiro = z.strictObject({
  titulo: texto,
  etapas: z.array(EtapaDoRoteiro).min(1).max(8),
  quando: z.strictObject({
    tipo: z.enum(["agora", "agendado"]),
    /** Em palavras: "Agora", "Toda segunda às 09:00". */
    descricao: z.string().default(""),
    agendamento: Agendamento.optional(),
    /** O pedido tem um horário que a IA não aplicou: o cartão oferece "Agendar" com um clique. */
    sugerido: Agendamento.optional(),
  }),
  /** O que ficou ambíguo ou faltando, para a pessoa responder em "Corrigir". */
  duvidas: z.array(texto).default([]),
  /** "ia": montado pela IA da equipe; "simples": pelas palavras do pedido, sem IA. */
  origem: z.enum(["ia", "simples"]).default("simples"),
});
export type Roteiro = z.infer<typeof Roteiro>;

// ───────────────────────────── Tarefa e espaço de trabalho ─────────────────────────────────────────

/**
 * Uma tarefa é um trabalho que se repete: um fluxo com agentes, um agendamento e,
 * no HUD, uma conversa própria com o histórico das execuções.
 */
/**
 * Etapa 29 (wireframe v0.2, §5.1): como a tarefa escolhe quem faz e com qual IA.
 * - automatico: o hub escolhe a IA de cada etapa e troca sozinho quando uma falha (só pede
 *   permissão quando a troca muda os dados de lugar ou o custo);
 * - assistido: antes de começar, mostra quem faz o quê e espera o "Começar"; toda troca de IA
 *   no meio espera você;
 * - manual: cada etapa vai com a IA que você escolheu (no bloco, no agente ou a da equipe); o hub
 *   não escolhe nem troca sozinho.
 */
export const ModoDaTarefa = z.enum(["automatico", "assistido", "manual"]);
export type ModoDaTarefa = z.infer<typeof ModoDaTarefa>;

export const Tarefa = z.strictObject({
  id: identificador,
  nome: texto,
  descricao: z.string().trim().default(""),
  /** De qual modelo pronto a tarefa nasceu, se de algum. */
  modelo: identificador.optional(),
  agendamento: Agendamento.default({ tipo: "manual" }),
  /** Fuso em que os horários foram escritos (IANA, ex.: America/Sao_Paulo). */
  fuso: texto.default("America/Sao_Paulo"),
  /** Pausada = não dispara pelo agendamento, mas ainda roda manualmente. */
  ativa: z.boolean().default(true),
  criada_em: texto,
  fluxo: Fluxo,
  /**
   * D53: os endereços que a pessoa aprovou ao agendar. No horário, ninguém está olhando: o envio
   * para eles sai sem perguntar de novo, só nas execuções do agendamento (outro endereço, ou uma
   * execução manual, pergunta como sempre).
   */
  envio_aprovado: z.strictObject({ para: z.array(texto).max(20), em: texto }).optional(),
  /** Etapa 15: o projeto a que a tarefa pertence (os agentes recebem a pasta de conhecimento dele). */
  projeto: identificador.optional(),
  /** Etapa 16: quanto a tarefa pesa no progresso do projeto (sem nada: 1). Quem dá é a pessoa. */
  peso: z.number().int().min(1).max(10).optional(),
  /** Etapa 29: o modo da tarefa (sem nada: automático). */
  modo: ModoDaTarefa.optional(),
  /** Etapa 30: o que a tarefa usa de cada serviço. Só restringe a equipe e os agentes. */
  servicos: ModosDosServicos.optional(),
});
export type Tarefa = z.infer<typeof Tarefa>;

// ───────────────────────────── Projeto (Etapa 15, D54, D55) ─────────────────────────────────────────

/**
 * Uma mudança que um agente propôs num documento oficial do projeto (o PROJETO.md, as
 * convenções, uma decisão nova). Só vai para o arquivo quando a pessoa aceita.
 */
export const PropostaDoProjeto = z.strictObject({
  id: texto,
  /** O arquivo, dentro da pasta .hubagentes: "PROJETO.md", "decisoes/2026-12-01-titulo.md". */
  documento: texto,
  /** O documento inteiro como ficaria (com as propriedades do topo). */
  conteudo: z.string(),
  motivo: z.string().default(""),
  /** Quem propôs: o id do agente. */
  autor: texto,
  tarefa_id: z.string().optional(),
  em: texto,
  /**
   * O SHA-256 do arquivo como o agente o viu (null: o arquivo não existia). Se o arquivo mudou
   * desde então (editado em outro programa), aceitar não sobrescreve: vira uma cópia de conflito.
   */
  base: z.string().nullable(),
});
export type PropostaDoProjeto = z.infer<typeof PropostaDoProjeto>;

/**
 * Um projeto: uma pasta deste computador com uma pasta de conhecimento (.hubagentes/) em
 * Markdown. Fica só no hub, como as pastas autorizadas: o caminho não serve em outra máquina.
 */
export const Projeto = z.strictObject({
  id: identificador,
  nome: texto,
  /** A pasta do projeto (absoluta, autorizada para os agentes). */
  pasta: texto,
  criado_em: texto,
  propostas: z.array(PropostaDoProjeto).default([]),
});
export type Projeto = z.infer<typeof Projeto>;

/**
 * O espaço de trabalho: caderno e equipe valem para todas as tarefas
 * (como as regras do projeto, que valem para todas as conversas).
 */
export const Espaco = z.strictObject({
  versao: z.literal(2),
  caderno: Caderno,
  agentes: z.array(Agente),
  tarefas: z.array(Tarefa),
});
export type Espaco = z.infer<typeof Espaco>;

// ───────────────────────────── Execução (estado que o servidor guarda) ──────────────────────────────

export const StatusPasso = z.enum(["pendente", "em_andamento", "aguardando_aprovacao", "concluido"]);
export type StatusPasso = z.infer<typeof StatusPasso>;

export const Passo = z.strictObject({
  status: StatusPasso,
  resultado: z.string().optional(),
  /** Versão anterior, guardada quando o usuário pede ajuste. */
  anterior: z.string().optional(),
  /** Comentários de "pedir ajuste", em ordem. */
  ajustes: z.array(z.string()).default([]),
  /** Quantas vezes esse bloco já entregou. */
  entregas: z.number().int().min(0).default(0),
  /** Etapa 22: na revisão, quantas vezes ela já devolveu o trabalho sozinha. */
  voltas: z.number().int().min(0).optional(),
});
export type Passo = z.infer<typeof Passo>;

/**
 * Uma execução carrega uma cópia da Planta. Assim ela é autossuficiente: pode ser salva,
 * retomada em outro chat ou em outra IA, e não quebra se o usuário editar a Planta no meio.
 */
export const Execucao = z.strictObject({
  versao: z.literal(1),
  id: texto,
  iniciada_em: texto,
  estado: z.enum(["em_andamento", "concluida", "cancelada"]),
  planta: Planta,
  /** Ordem em que os blocos são considerados (ordem topológica do fluxo). */
  ordem: z.array(identificador),
  passos: z.record(z.string(), Passo),
  /** O roteiro confirmado pela pessoa (D37): vai para o pedido de cada etapa. */
  roteiro: Roteiro.optional(),
  /** Quantas etapas podem estar em andamento ao mesmo tempo (D38). Sem nada: uma de cada vez. */
  paralelas: z.number().int().min(1).max(8).optional(),
  /**
   * Etapa 27: a conversa até aqui (os pedidos e os resultados das execuções anteriores da tarefa),
   * para a mensagem nova continuar de onde parou, como num chat.
   */
  conversa: z.string().optional(),
});
export type Execucao = z.infer<typeof Execucao>;

// ───────────────────────────── Registro (a conversa e o log de cada tarefa) ────────────────────────

export const TipoEvento = z.enum([
  "tarefa_criada",
  "agendamento_alterado",
  "pausada",
  "retomada",
  "disparo",
  "perdida",
  "pulada",
  "pedido_entrada",
  "entrada",
  "execucao_iniciada",
  "etapa",
  "entrega",
  "aprovacao_pedida",
  "aprovado",
  "ajuste",
  "concluida",
  "cancelada",
  "nota",
  "erro",
  /** Um agente usou (ou pediu) uma ferramenta: ler um arquivo, salvar, buscar... (etapa 3). */
  "ferramenta",
]);
export type TipoEvento = z.infer<typeof TipoEvento>;

/** Uma linha do registro. A conversa da tarefa é esta lista, desenhada como chat. */
/**
 * Um arquivo anexado ao pedido (D35): o texto vai no material; o original fica guardado no hub
 * (pelo hash SHA-256 do conteúdo) para o agente anexar num e-mail ou consultar uma planilha
 * sem procurar nas pastas. Vai em `dados.anexos` do evento "entrada".
 */
export const AnexoDoPedido = z.strictObject({
  id: z.string().regex(/^[0-9a-f]{64}$/, "o id do anexo é o SHA-256 do conteúdo"),
  nome: texto,
  tamanho: z.number().int().nonnegative(),
});
export type AnexoDoPedido = z.infer<typeof AnexoDoPedido>;

export const Evento = z.strictObject({
  id: texto,
  em: texto,
  tipo: TipoEvento,
  /** "sistema", "voce" ou o id de um agente. */
  autor: texto,
  texto: z.string(),
  execucao_id: z.string().optional(),
  no_id: z.string().optional(),
  dados: z.record(z.string(), z.unknown()).optional(),
});
export type Evento = z.infer<typeof Evento>;

/**
 * Etapa 18 (D55): algo que a pessoa já aprovou nesta tarefa e que pode seguir sem perguntar de
 * novo (conforme a autonomia do agente). `alvo`: o destinatário, o arquivo, a pasta, o servidor.
 * - agendar: a pessoa aprovou ao agendar (o envio da D53);
 * - primeira_execucao: na execução acompanhada, tudo foi permitido e terminou sem erro;
 * - pessoa: a pessoa marcou "não perguntar de novo".
 */
export const AprovacaoPrevia = z.strictObject({
  ferramenta: texto,
  acao: texto,
  alvo: texto,
  /** O comando exato (terminal) ou outro detalhe que precisa ser igual. */
  detalhe: z.string().optional(),
  em: texto,
  origem: z.enum(["agendar", "primeira_execucao", "pessoa"]),
  /** A execução em que foi aprendida (primeira_execucao). */
  execucao_id: z.string().optional(),
});
export type AprovacaoPrevia = z.infer<typeof AprovacaoPrevia>;

export const EstadoRodada = z.enum(["coletando", "em_andamento", "aguardando_voce", "concluida", "cancelada"]);
export type EstadoRodada = z.infer<typeof EstadoRodada>;

/** Resumo de uma execução, para o histórico (o detalhe fica nos eventos). */
export const Rodada = z.strictObject({
  id: texto,
  numero: z.number().int().min(1),
  /** Etapa 19: "operacao" = uma operação começou (um commit, um arquivo, outra tarefa). */
  gatilho: z.enum(["manual", "agendamento", "operacao"]),
  /** Horário previsto, quando veio do agendamento. */
  horario: z.string().optional(),
  iniciada_em: texto,
  terminada_em: z.string().optional(),
  estado: EstadoRodada,
  resumo: z.string().optional(),
});
export type Rodada = z.infer<typeof Rodada>;

/**
 * A vida de uma tarefa: a conversa (eventos), o histórico de execuções (rodadas),
 * a execução aberta e a coleta do material de entrada. O HUD e o servidor MCP
 * leem e escrevem o mesmo formato.
 */
export const Vida = z.strictObject({
  eventos: z.array(Evento).default([]),
  rodadas: z.array(Rodada).default([]),
  execucao: Execucao.optional(),
  /** Antes de começar: o material das entradas, sendo coletado. */
  coleta: z
    .strictObject({
      rodada_id: texto,
      valores: z.record(z.string(), z.string()),
      roteiro: Roteiro.optional(),
      /** Etapa 29: "@Patch ...": a execução vai só para este agente (o id dele). */
      para: z.string().optional(),
    })
    .optional(),
  /** Até que momento o agendamento já foi conferido. */
  conferido_ate: z.string().optional(),
  /** Etapa 18: o que a pessoa já aprovou nesta tarefa (ver AprovacaoPrevia). Sem nada: nenhuma. */
  aprovacoes: z.array(AprovacaoPrevia).optional(),
});
export type Vida = z.infer<typeof Vida>;
