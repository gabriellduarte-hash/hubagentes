/**
 * Formato dos dados do hub. Cada esquema serve para duas coisas:
 *   1. validar o que vem de fora (YAML de cargo, Planta salva pelo HUD, execução salva pelo servidor);
 *   2. gerar o tipo TypeScript com z.infer, para o código e os dados nunca divergirem.
 *
 * Convenção: campos de DADOS (o que vai para arquivo) usam snake_case (sabe_fazer, enviar_para),
 * porque são editados à mão e trafegam entre HUD, servidor MCP e IAs. Funções e variáveis usam camelCase.
 */
import { z } from "zod";

// Mensagens de validação em português.
z.config(z.locales.pt());

// A receita (o tipo de trabalho; antes, o cargo do agente) e os tipos básicos vêm dos contratos
// do HPS (D34).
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
export const ProvedorMotor = z.enum(["openrouter", "gemini", "groq", "github", "mistral", "ollama", "openai", "codex", "claude", "claude_code", "antigravity", "acp"]);
export type ProvedorMotor = z.infer<typeof ProvedorMotor>;

export const Motor = z.strictObject({
  provedor: ProvedorMotor,
  modelo: texto,
  /** Só na IA principal (etapa 4): cada parte usa um modelo do perfil da receita, desta mesma IA. */
  por_perfil: z.boolean().optional(),
});
export type Motor = z.infer<typeof Motor>;

/**
 * Etapa 30 (wireframe v0.2, §6 e §8): os serviços que as ferramentas usam. Cada um fica em
 * automático (segue dentro das permissões que a pessoa deu), manual (prepara e espera a pessoa
 * aprovar cada uso) ou bloqueado (as IAs nem recebem as ferramentas dele). Vale o mais
 * restrito entre o geral e a tarefa (servicos.ts).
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
  // até 4 partes ao mesmo tempo por tarefa). Tudo ajustável em Avançado.
  profundidade: inteiro(0, 3, 3),
  ajudas: inteiro(0, 5, 2),
  tentativas: inteiro(0, 3, 2),
  /** D82: no máximo quantas partes de uma execução ao mesmo tempo (antes, `agentes_por_tarefa`). */
  partes_por_tarefa: inteiro(1, 8, 4),
  revisao_externa: z.boolean().catch(true).default(true),
  orcamento_tokens: inteiro(0, 10_000_000, 0),
  /** D40: quando a IA de uma parte falha (limite, fora do ar), a IA principal assume a etapa. */
  reserva: z.boolean().catch(true).default(true),
  /** Etapa 21: a revisão do Hex usa uma IA diferente das que fizeram o trabalho (quando há outra conectada). */
  revisao_independente: z.boolean().catch(false).default(false),
  /**
   * Etapa 39 (§5.5): outra IA revisa sozinha os textos importantes (contrato, proposta,
   * comunicado…). O que o pedido manda revisar é revisado mesmo com isto desligado.
   */
  revisao_importante: z.boolean().catch(true).default(true),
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
   * Etapa 27: quem escolhe a IA das etapas sem IA própria. "automatica": a IA principal, ou outra
   * conectada que combine claramente mais com a etapa (código, imagens, material longo).
   * "equipe" (nome antigo, mantido nos dados): sempre a IA principal.
   */
  escolha_ia: z.enum(["automatica", "equipe"]).catch("automatica").default("automatica"),
  /**
   * Etapa 37 (§4 do plano da v0.5): quando o plano espera o "Começar". "risco": só quando envia
   * para fora, repete sozinho, apaga, publica ou usa uma IA que cobra por uso (o resto começa
   * sozinho, com a cópia e o "Desfazer" como rede). "sempre": todo plano espera.
   */
  aprovar_plano: z.enum(["risco", "sempre"]).catch("risco").default("risco"),
  /**
   * Etapa 27 (D68): quantas execuções anteriores a conversa lembra (0 = nenhuma). As duas mais
   * recentes vão inteiras; as outras, resumidas, com um teto de uns 5,5 mil tokens no total.
   */
  conversa_execucoes: inteiro(0, 10, 10),
  /** Etapa 30: o padrão geral para cada serviço (sem nada: automático). */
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
  /** A IA principal (D25): as partes sem uma IA escolhida trabalham com esta. */
  motor_padrao: Motor.optional(),
  /** D82: o tom de tudo o que o hub escreve (antes, de cada agente). */
  tom: z
    .strictObject({
      formalidade: Formalidade.optional(),
      observacao: texto.optional(),
    })
    .default({}),
  /**
   * D82: as respostas às perguntas de cada receita (antes, de cada agente):
   * { receita: { pergunta: resposta } }. Cada parte recebe as da receita dela.
   */
  respostas: z.record(z.string(), z.record(z.string(), z.string())).default({}),
  /** Os limites da orquestração (D38). Sem nada, valem os padrões. */
  politica: Politica.optional(),
});
export type Caderno = z.infer<typeof Caderno>;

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
 * D82: uma parte do trabalho, feita por uma IA. Não há mais agentes: a parte diz o que fazer
 * (`instrucoes`) e segue uma receita interna (o texto de um antigo cargo: missão, o que entrega,
 * limites, ferramentas, skills). A receita não aparece para a pessoa.
 * `instrucoes` vazia = o trabalho de sempre da receita (tarefa_padrao).
 */
export const NoParte = z.strictObject({
  id: identificador,
  tipo: z.literal("parte"),
  /** O id da receita no catálogo (os antigos cargos: "analista-dados", "revisor-qualidade"...). */
  receita: identificador,
  /** Uma linha para a tela ("Fazer os gráficos"). Sem nada: o começo das instruções. */
  titulo: texto.optional(),
  instrucoes: z.string().trim().default(""),
  /** Etapa 21: a IA desta parte. Sem nada: a escolha automática, ou a IA principal. */
  motor: Motor.optional(),
  /**
   * Etapa 30: as ferramentas que esta etapa não recebe (o id, ou o começo dele: "google__gmail"
   * tira todas as do Gmail; "mcp" as de outros servidores). Só restringe o que o cargo dá.
   */
  ferramentas_fora: z.array(texto).max(60).optional(),
  /**
   * Etapa 26: a mesma parte em 2 ou 3 IAs, ao mesmo tempo, e a revisão escolhe a melhor versão. Cada
   * IA só lê e pesquisa (nada é salvo nem enviado duas vezes). Vale quando a execução começa.
   */
  varias_ias: z.array(Motor).min(2).max(3).optional(),
  /** Etapa 26 (só na execução): este bloco é a versão `n` de `total` do bloco `de`. */
  versao_de: z.strictObject({ de: identificador, n: z.number().int().min(1).max(3), total: z.number().int().min(2).max(3) }).optional(),
  /** Etapa 26 (só na execução): este bloco compara as versões e entrega a escolhida. */
  escolhe: z.boolean().optional(),
  posicao: Posicao.optional(),
});
export type NoParte = z.infer<typeof NoParte>;

/** Ponto de parada: o usuário aprova ou pede ajuste do que a parte anterior entregou. */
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

export const No = z.discriminatedUnion("tipo", [NoEntrada, NoParte, NoAprovacao, NoSaida]);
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
 * Tudo o que uma execução precisa, num pacote só: o caderno e o fluxo (D82: sem agentes).
 * No HUD, a Planta é montada na hora a partir do espaço de trabalho e de uma tarefa.
 */
export const Planta = z.strictObject({
  versao: z.literal(2),
  nome: texto,
  caderno: Caderno,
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
  /** "revisar": a revisão que o hub põe antes de algo sair (D38). */
  tipo: z.enum(["fazer", "enviar_email", "revisar"]),
  descricao: texto,
  para: z.array(z.string()).default([]),
  anexar: z.array(z.string()).default([]),
  /** D82: a receita da parte (antes, o cargo de quem fazia). Sem nada: a receita geral. */
  receita: identificador.optional(),
  /** Os números (1, 2...) das etapas cujo resultado esta usa (D38). Sem nada: a anterior. */
  depende_de: z.array(z.number().int().min(1).max(8)).optional(),
  /** Posta pelo hub (a revisão obrigatória da política), não pela pessoa nem pela IA. */
  automatica: z.boolean().optional(),
  /** Etapa 21: a IA desta etapa, escolhida pela pessoa (o hub sugere). Sem nada: a automática. */
  motor: Motor.optional(),
  /** Etapa 39: a revisão vai com uma IA diferente das que fizeram o trabalho (quando há outra conectada). */
  outra_ia: z.boolean().optional(),
});
export type EtapaDoRoteiro = z.infer<typeof EtapaDoRoteiro>;

/**
 * Etapa 37 (§3, §4 do plano da v0.5): uma pergunta que impede o plano, para responder no próprio
 * plano. A resposta vira uma linha no pedido ("Resposta: a planilha está em …"), e o plano é refeito.
 */
export const PerguntaDoPlano = z.strictObject({
  id: z.string().min(1),
  texto,
  /** "texto": uma linha livre; "hora": um horário; "escolha": uma das opções. */
  tipo: z.enum(["texto", "hora", "escolha"]),
  /** O exemplo do que escrever ("C:\Vendas\vendas.xlsx ou o link do Google Drive"). */
  dica: z.string().optional(),
  /** A linha que entra no pedido, com {valor} no lugar da resposta (nos tipos texto e hora). */
  resposta: z.string().optional(),
  opcoes: z
    .array(
      z.strictObject({
        rotulo: texto,
        /** A linha que entra no pedido; com {valor}, a opção pede um detalhe (o campo de `pede`). */
        resposta: texto,
        pede: z.string().optional(),
      }),
    )
    .default([]),
});
export type PerguntaDoPlano = z.infer<typeof PerguntaDoPlano>;

/**
 * O roteiro de um pedido (D37): como o hub entendeu o que foi pedido, em etapas, e quando.
 * A pessoa confere e confirma antes de começar; a IA trabalha seguindo o roteiro; o hub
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
  /** Etapa 37: o que impede o plano, para responder no próprio plano (no máximo 3, juntas). */
  perguntas: z.array(PerguntaDoPlano).max(3).optional(),
  /**
   * "ia": montado pela IA principal; "simples": pelas palavras do pedido, sem IA; "molde": um pedido
   * de escritório conhecido (o relatório de dados do §3), montado pelo hub, sem IA.
   */
  origem: z.enum(["ia", "simples", "molde"]).default("simples"),
});
export type Roteiro = z.infer<typeof Roteiro>;

// ───────────────────────────── Tarefa e espaço de trabalho ─────────────────────────────────────────

/**
 * Uma tarefa é um trabalho que se repete: um fluxo com partes, um agendamento e,
 * no HUD, uma conversa própria com o histórico das execuções.
 */
/**
 * Etapa 29 (wireframe v0.2, §5.1): como a tarefa escolhe quem faz e com qual IA.
 * - automatico: o hub escolhe a IA de cada etapa e troca sozinho quando uma falha (só pede
 *   permissão quando a troca muda os dados de lugar ou o custo);
 * - assistido: antes de começar, mostra quem faz o quê e espera o "Começar"; toda troca de IA
 *   no meio espera você;
 * - manual: cada etapa vai com a IA que você escolheu (na parte ou a principal); o hub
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
  /** Etapa 15: o projeto a que a tarefa pertence (as partes recebem a pasta de conhecimento dele). */
  projeto: identificador.optional(),
  /** Etapa 16: quanto a tarefa pesa no progresso do projeto (sem nada: 1). Quem dá é a pessoa. */
  peso: z.number().int().min(1).max(10).optional(),
  /** Etapa 29: o modo da tarefa (sem nada: automático). */
  modo: ModoDaTarefa.optional(),
  /** Etapa 30: o que a tarefa usa de cada serviço. Só restringe o padrão. */
  servicos: ModosDosServicos.optional(),
  /** D82: quanto a tarefa faz sem perguntar (antes, por agente). Sem nada: a da receita (assistido). */
  autonomia: Autonomia.optional(),
  /**
   * Etapa 38: o horário que passou com o hub desligado. "rodar" (o padrão): roda uma vez quando o
   * hub volta; "pular": espera o próximo; "perguntar": a conversa pergunta, com os dois botões.
   */
  ao_perder: z.enum(["rodar", "pular", "perguntar"]).optional(),
  /** Etapa 38: o horário chega com a execução anterior ainda aberta. "pular" (o padrão) ou "esperar" ela terminar. */
  se_ocupada: z.enum(["esperar", "pular"]).optional(),
  /**
   * Etapa 38: o plano que a pessoa aprovou (ao agendar, ou ao mudar o plano da tarefa). É o modelo:
   * cada execução que começa sozinha (pelo horário ou por um gatilho) segue ele, com as mesmas
   * etapas e as mesmas IAs.
   */
  plano: Roteiro.optional(),
});
export type Tarefa = z.infer<typeof Tarefa>;

/** Etapa 38: quanto atraso ainda é "na hora" (o hub confere a cada 30 segundos). Passou disso, o horário foi perdido. */
export const TOLERANCIA_DO_HORARIO_MS = 15 * 60_000;

// ───────────────────────────── Projeto (Etapa 15, D54, D55) ─────────────────────────────────────────

/**
 * Uma mudança que uma IA propôs num documento oficial do projeto (o PROJETO.md, as
 * convenções, uma decisão nova). Só vai para o arquivo quando a pessoa aceita.
 */
export const PropostaDoProjeto = z.strictObject({
  id: texto,
  /** O arquivo, dentro da pasta .hubagentes: "PROJETO.md", "decisoes/2026-12-01-titulo.md". */
  documento: texto,
  /** O documento inteiro como ficaria (com as propriedades do topo). */
  conteudo: z.string(),
  motivo: z.string().default(""),
  /** Quem propôs: a receita da parte (antes, o id do agente). */
  autor: texto,
  tarefa_id: z.string().optional(),
  em: texto,
  /**
   * O SHA-256 do arquivo como a IA o viu (null: o arquivo não existia). Se o arquivo mudou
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
  /** A pasta do projeto (absoluta, autorizada para as IAs). */
  pasta: texto,
  criado_em: texto,
  propostas: z.array(PropostaDoProjeto).default([]),
});
export type Projeto = z.infer<typeof Projeto>;

/**
 * O espaço de trabalho: o caderno (as Preferências) vale para todas as tarefas
 * (como as regras do projeto, que valem para todas as conversas).
 */
export const Espaco = z.strictObject({
  versao: z.literal(3),
  caderno: Caderno,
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
  /** Etapa 39: quantas vezes a conferência do hub devolveu esta parte para a IA corrigir. */
  conferencias: z.number().int().min(0).optional(),
});
export type Passo = z.infer<typeof Passo>;

/**
 * Uma execução carrega uma cópia da Planta. Assim ela é autossuficiente: pode ser salva,
 * retomada em outro chat ou em outra IA, e não quebra se o usuário editar a Planta no meio.
 */
export const Execucao = z.strictObject({
  versao: z.literal(2),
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
  /** Uma IA usou (ou pediu) uma ferramenta: ler um arquivo, salvar, buscar... (etapa 3). */
  "ferramenta",
  /** Etapa 46 (D106): uma pergunta ou uma conversa na tarefa, fora das execuções. */
  "pergunta",
  /** Etapa 46: a resposta da IA à pergunta (sem trabalho: nada muda). */
  "resposta",
]);
export type TipoEvento = z.infer<typeof TipoEvento>;

/** Uma linha do registro. A conversa da tarefa é esta lista, desenhada como chat. */
/**
 * Um arquivo anexado ao pedido (D35): o texto vai no material; o original fica guardado no hub
 * (pelo hash SHA-256 do conteúdo) para a IA anexar num e-mail ou consultar uma planilha
 * sem procurar nas pastas. Vai em `dados.anexos` do evento "entrada".
 */
export const AnexoDoPedido = z.strictObject({
  id: z.string().regex(/^[0-9a-f]{64}$/, "o id do anexo é o SHA-256 do conteúdo"),
  nome: texto,
  tamanho: z.number().int().nonnegative(),
});
export type AnexoDoPedido = z.infer<typeof AnexoDoPedido>;

/**
 * Etapa 48: um arquivo de uma pergunta da conversa, guardado com ela: o texto que o painel leu e,
 * com o hub, a referência ao original (D35). O "Fazer como tarefa" devolve o arquivo ao pedido.
 */
export const AnexoDaConversa = z.strictObject({
  nome: texto,
  texto: z.string(),
  aviso: z.string().optional(),
  original: z
    .strictObject({
      id: z.string().regex(/^[0-9a-f]{64}$/),
      tamanho: z.number().int().nonnegative(),
    })
    .optional(),
});
export type AnexoDaConversa = z.infer<typeof AnexoDaConversa>;

export const Evento = z.strictObject({
  id: texto,
  em: texto,
  tipo: TipoEvento,
  /** "sistema", "voce" ou a receita da parte (antes de D82, o id de um agente). */
  autor: texto,
  texto: z.string(),
  execucao_id: z.string().optional(),
  no_id: z.string().optional(),
  dados: z.record(z.string(), z.unknown()).optional(),
});
export type Evento = z.infer<typeof Evento>;

/**
 * Etapa 18 (D55): algo que a pessoa já aprovou nesta tarefa e que pode seguir sem perguntar de
 * novo (conforme a autonomia da tarefa). `alvo`: o destinatário, o arquivo, a pasta, o servidor.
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
    })
    .optional(),
  /** Até que momento o agendamento já foi conferido. */
  conferido_ate: z.string().optional(),
  /** Etapa 38 ("esperar"): o horário que chegou com uma execução aberta e começa quando ela fechar. */
  espera_vez: z.string().optional(),
  /** Etapa 38 ("perguntar"): o horário perdido que espera a pessoa decidir (rodar agora ou pular). */
  horario_perdido: z.string().optional(),
  /** Etapa 18: o que a pessoa já aprovou nesta tarefa (ver AprovacaoPrevia). Sem nada: nenhuma. */
  aprovacoes: z.array(AprovacaoPrevia).optional(),
});
export type Vida = z.infer<typeof Vida>;
