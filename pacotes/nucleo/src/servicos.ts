/**
 * Etapa 30 (wireframe v0.2, §6 e §8): ferramentas e autonomia por tarefa.
 *
 * - **Serviços:** as ferramentas se agrupam pelo que usam (arquivos, web, e-mail, Agenda, Drive,
 *   terminal, Git, outros servidores MCP, colegas). Cada serviço fica em automático, manual ou
 *   bloqueado.
 * - **Três níveis e a etapa:** o padrão da equipe (`politica.servicos`), o agente
 *   (`agente.servicos`) e a tarefa (`tarefa.servicos`). Vale o mais restrito: um nível mais
 *   específico nunca amplia o de cima. A etapa ainda pode desligar ferramentas uma a uma
 *   (`ferramentas_fora`), e também só restringe.
 * - **Automático não é acesso livre:** segue dentro do que a pessoa já deu (as pastas liberadas,
 *   os envios aprovados). O que sai do hub ou muda algo fora disso continua perguntando.
 * - **Manual:** o hub prepara e espera a pessoa aprovar cada uso, mesmo numa pasta liberada; nada
 *   segue pela aprovação prévia (Etapa 18).
 * - **Bloqueado:** os agentes nem recebem as ferramentas; o pedido de uma IA que tente mesmo
 *   assim é recusado pelo hub.
 */
import type { Caderno, ModoDoServico, ModosDosServicos, Servico } from "./esquema";
import { politicaDe } from "./politica";

export const SERVICOS: Readonly<Record<Servico, { nome: string; descricao: string }>> = {
  arquivos: { nome: "Arquivos e dados", descricao: "Ler, listar e salvar arquivos nas pastas liberadas, planilhas e código." },
  web: { nome: "Pesquisa na web", descricao: "Buscar na web e ler páginas." },
  email: { nome: "E-mail", descricao: "Enviar e-mail pela sua conta ou pelo Gmail." },
  agenda: { nome: "Agenda", descricao: "Ver e mudar a Agenda do Google." },
  drive: { nome: "Drive", descricao: "Ler e criar arquivos no Google Drive." },
  terminal: { nome: "Terminal", descricao: "Rodar comandos no computador (testes, scripts)." },
  git: { nome: "Git e GitHub", descricao: "Commits, branches, issues e PRs." },
  mcp: { nome: "Outros servidores MCP", descricao: "Ferramentas dos servidores MCP que você cadastrou e das extensões com código." },
  colegas: { nome: "Ajuda de colegas", descricao: "Um agente chama outro da equipe no meio da etapa." },
};

export const ORDEM_DOS_SERVICOS: readonly Servico[] = ["arquivos", "web", "email", "agenda", "drive", "terminal", "git", "mcp", "colegas"];

export const MODOS_DO_SERVICO: Readonly<Record<ModoDoServico, { nome: string; descricao: string }>> = {
  automatico: {
    nome: "Automático",
    descricao: "Segue sozinho dentro do que você já permitiu (pastas liberadas, envios aprovados). O resto pergunta.",
  },
  manual: { nome: "Manual", descricao: "O agente prepara e espera você aprovar cada uso." },
  bloqueado: { nome: "Bloqueado", descricao: "Os agentes nem recebem essas ferramentas." },
};

const POR_FERRAMENTA: Readonly<Record<string, Servico>> = {
  ler_arquivo: "arquivos",
  listar_pasta: "arquivos",
  salvar_arquivo: "arquivos",
  consultar_dados: "arquivos",
  ler_codigo: "arquivos",
  buscar_codigo: "arquivos",
  editar_codigo: "arquivos",
  atualizar_projeto: "arquivos",
  buscar_no_projeto: "arquivos",
  buscar_web: "web",
  ler_pagina: "web",
  enviar_email: "email",
  terminal: "terminal",
  git: "git",
  github: "git",
  pedir_ajuda: "colegas",
};

/** O serviço de uma ferramenta (as do Google pelo serviço dela; as de outros servidores MCP: "mcp"). */
export function servicoDaFerramenta(id: string): Servico | undefined {
  if (id.startsWith("google__gmail__")) return "email";
  if (id.startsWith("google__agenda__")) return "agenda";
  if (id.startsWith("google__drive__")) return "drive";
  // Etapa 13: as ferramentas das extensões com código também são servidores MCP.
  if (id.startsWith("mcp__") || id.startsWith("ext__")) return "mcp";
  return POR_FERRAMENTA[id];
}

/** D64: os serviços do Google que um cargo usa (Gmail e Agenda para quem cuida de e-mail, Drive para quem lê arquivos). */
export function servicosGoogleDoCargo(cargo: { ferramentas: readonly string[] } | undefined): ("gmail" | "agenda" | "drive")[] {
  if (!cargo) return [];
  const servicos: ("gmail" | "agenda" | "drive")[] = [];
  if (cargo.ferramentas.includes("enviar_email")) servicos.push("gmail", "agenda");
  if (cargo.ferramentas.includes("ler_arquivo")) servicos.push("drive");
  return servicos;
}

const PESO: Readonly<Record<ModoDoServico, number>> = { automatico: 0, manual: 1, bloqueado: 2 };

/** O mais restrito de dois modos. */
export const maisRestrito = (a: ModoDoServico, b: ModoDoServico): ModoDoServico => (PESO[b] > PESO[a] ? b : a);

export type OrigemDoModo = "padrao" | "equipe" | "agente" | "tarefa";

export interface ModoEfetivo {
  modo: ModoDoServico;
  /** Quem deixou assim (o nível mais geral, quando dois dizem o mesmo). */
  origem: OrigemDoModo;
}

export interface NiveisDoServico {
  caderno?: Pick<Caderno, "politica"> | undefined;
  agente?: { servicos?: ModosDosServicos | undefined } | undefined;
  tarefa?: { servicos?: ModosDosServicos | undefined } | undefined;
}

/** O modo que vale para um serviço: o mais restrito entre a equipe, o agente e a tarefa. */
export function modoDoServico(servico: Servico, niveis: NiveisDoServico): ModoEfetivo {
  let atual: ModoEfetivo = { modo: "automatico", origem: "padrao" };
  const passos: [OrigemDoModo, ModoDoServico | undefined][] = [
    ["equipe", politicaDe(niveis.caderno).servicos[servico]],
    ["agente", niveis.agente?.servicos?.[servico]],
    ["tarefa", niveis.tarefa?.servicos?.[servico]],
  ];
  for (const [origem, modo] of passos) if (modo && PESO[modo] > PESO[atual.modo]) atual = { modo, origem };
  return atual;
}

export type ModosEfetivos = Readonly<Record<Servico, ModoEfetivo>>;

/** O modo de todos os serviços para um agente numa tarefa. */
export function modosDosServicos(niveis: NiveisDoServico): ModosEfetivos {
  return Object.fromEntries(ORDEM_DOS_SERVICOS.map((s) => [s, modoDoServico(s, niveis)])) as Record<Servico, ModoEfetivo>;
}

/** A ferramenta está na lista da etapa (pelo id, ou pelo começo: "google__gmail", "mcp")? */
export const ferramentaFora = (id: string, fora: readonly string[] | undefined) => !!fora?.some((f) => id === f || id.startsWith(`${f}__`));

/**
 * As ferramentas que a etapa recebe: sem as de serviço bloqueado e sem as que a etapa desligou.
 * Só restringe: nunca acrescenta nada ao que o cargo e a política dão.
 */
export function ferramentasDaEtapa<T extends { id: string }>(ferramentas: readonly T[], modos: ModosEfetivos, fora?: readonly string[]): T[] {
  return ferramentas.filter((f) => {
    if (ferramentaFora(f.id, fora)) return false;
    const servico = servicoDaFerramenta(f.id);
    return !servico || modos[servico].modo !== "bloqueado";
  });
}

/** Por que uma ferramenta não chega à etapa (para a tela e para a recusa do hub), ou undefined. */
export function motivoDeFora(id: string, modos: ModosEfetivos, fora?: readonly string[]): string | undefined {
  const servico = servicoDaFerramenta(id);
  if (servico && modos[servico].modo === "bloqueado") {
    const onde = { padrao: "", equipe: " pela equipe", agente: " para este agente", tarefa: " nesta tarefa" }[modos[servico].origem];
    return `${SERVICOS[servico].nome} está bloqueado${onde}`;
  }
  if (ferramentaFora(id, fora)) return "Desligada nesta etapa";
  return undefined;
}

/** Os modos por serviço de uma tarefa (para a linha do cabeçalho): quantos em manual, quantos bloqueados. */
export function resumoDosServicos(niveis: Omit<NiveisDoServico, "agente">): { manuais: Servico[]; bloqueados: Servico[] } {
  const modos = modosDosServicos(niveis);
  return {
    manuais: ORDEM_DOS_SERVICOS.filter((s) => modos[s].modo === "manual"),
    bloqueados: ORDEM_DOS_SERVICOS.filter((s) => modos[s].modo === "bloqueado"),
  };
}

/** Um conjunto pronto de ferramentas para a etapa (§6.4: "aplicar conjuntos predefinidos"). */
export const CONJUNTOS_DE_FERRAMENTAS: Readonly<Record<"tudo" | "leitura" | "sem_envio", { nome: string; fora: readonly string[] }>> = {
  tudo: { nome: "Tudo o que o cargo usa", fora: [] },
  leitura: {
    nome: "Só ler e pesquisar",
    fora: ["salvar_arquivo", "editar_codigo", "atualizar_projeto", "enviar_email", "terminal", "git", "github", "google__gmail", "google__agenda", "mcp"],
  },
  sem_envio: { nome: "Sem enviar nada para fora", fora: ["enviar_email", "github", "google__gmail", "mcp"] },
};
