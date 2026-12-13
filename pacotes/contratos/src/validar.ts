/**
 * O validador do HPS 1.0: o mesmo para os agentes nativos, para os de fora e para a linha de
 * comando (`hubagentes validar`). Não lê disco: recebe os dados já lidos e uma função que diz
 * se um arquivo existe no pacote. Assim roda no hub, no painel e no SDK.
 */
import type { z } from "zod";
import { Arquetipo } from "./agente";
import { Manifesto, nomeDoPacote } from "./manifesto";
import { PERMISSAO_DA_FERRAMENTA, PERMISSOES, type Permissao } from "./permissoes";
import { satisfaz } from "./semver";
import { PUBLICADOR_NATIVO, VERSAO_HUB } from "./versao";

export interface Resultado<T> {
  ok: boolean;
  problemas: string[];
  avisos: string[];
  valor?: T | undefined;
}

/**
 * O básico de trabalhar em equipe: todo agente cria resultados e pode pedir ajuda a um colega
 * (etapa 5). Declarar é opcional.
 */
export const PERMISSOES_BASICAS: readonly Permissao[] = ["artifacts.create", "agents.delegate"];

/** Nomes que agentes de fora não podem usar: a voz do hub e os reservados para papéis nativos futuros. */
export const NOMES_RESERVADOS = ["Loop", "Bloop", "Echo", "Flux", "Wisp", "Rune", "Mote"] as const;

export function problemasDoZod(erro: z.ZodError, onde: string): string[] {
  return erro.issues.map((i) => `${onde}${i.path.length ? ` › ${i.path.join(".")}` : ""}: ${i.message}`);
}

export interface OpcoesDeValidacao {
  /** Veio da pasta de agentes nativos. Só o hub decide isso; o manifesto não consegue se declarar nativo. */
  nativo?: boolean;
  /** A versão do hub que vai rodar o pacote (padrão: esta). */
  versaoHub?: string;
  /** O arquivo existe dentro do pacote? Sem a função, não confere. */
  existe?: (caminho: string) => boolean;
}

export function validarManifesto(dados: unknown, opcoes: OpcoesDeValidacao = {}): Resultado<Manifesto> {
  const r = Manifesto.safeParse(dados);
  if (!r.success) return { ok: false, problemas: problemasDoZod(r.error, "manifest.json"), avisos: [] };
  const m = r.data;
  const problemas: string[] = [];
  const avisos: string[] = [];
  const versaoHub = opcoes.versaoHub ?? VERSAO_HUB;

  if (opcoes.nativo && m.publisher.id !== PUBLICADOR_NATIVO) {
    problemas.push(`manifest.json › publisher.id: receita nativa precisa ser publicada por ${PUBLICADOR_NATIVO}`);
  }
  if (!opcoes.nativo && (m.publisher.id === PUBLICADOR_NATIVO || m.publisher.id.startsWith(`${PUBLICADOR_NATIVO}.`))) {
    problemas.push(`manifest.json › publisher.id: ${PUBLICADOR_NATIVO} é reservado aos pacotes nativos do hub`);
  }
  if (!satisfaz(versaoHub, m.compatibility.hub)) {
    problemas.push(`manifest.json › compatibility.hub: o pacote pede o hub "${m.compatibility.hub}", e este hub é a versão ${versaoHub}`);
  }
  if (opcoes.existe) {
    for (const [chave, caminho] of Object.entries(m.entrypoint)) {
      if (!opcoes.existe(caminho)) problemas.push(`manifest.json › entrypoint.${chave}: o arquivo ${caminho} não está no pacote`);
    }
    if (m.readme && !opcoes.existe(m.readme)) problemas.push(`manifest.json › readme: o arquivo ${m.readme} não está no pacote`);
  }
  // Etapa 13: só tool e integration rodam código, e por enquanto só em Node.js (fora do hub).
  const comCodigo = m.type === "tool" || m.type === "integration";
  if (comCodigo && m.runtime.type === "declarative") {
    problemas.push(`manifest.json › runtime.type: um pacote ${m.type} roda código; use "node"`);
  } else if (comCodigo && m.runtime.type !== "node") {
    problemas.push(`manifest.json › runtime.type: "${m.runtime.type}" ainda não é aceito; o hub roda o código dos pacotes só em Node.js`);
  } else if (!comCodigo && m.runtime.type !== "declarative") {
    problemas.push(`manifest.json › runtime.type: pacotes ${m.type} são declarativos (sem código); só tool e integration rodam código`);
  }
  if (m.type === "workflow") {
    avisos.push("pacotes do tipo workflow são reconhecidos, mas esta versão do hub ainda não instala fluxos");
  }
  return { ok: problemas.length === 0, problemas, avisos, valor: m };
}

/** A definição do agente (`agent/agent.yaml` já lido) contra o manifesto dele. */
export function validarDefinicaoDeAgente(manifesto: Manifesto, definicao: unknown): Resultado<Arquetipo> {
  const onde = manifesto.entrypoint.definition ?? "definição";
  const r = Arquetipo.safeParse(definicao);
  if (!r.success) return { ok: false, problemas: problemasDoZod(r.error, onde), avisos: [] };
  const a = r.data;
  const problemas: string[] = [];
  const avisos: string[] = [];

  const papel = nomeDoPacote(manifesto);
  if (a.id !== papel) problemas.push(`${onde} › id: o papel "${a.id}" precisa ser igual ao fim do id do pacote ("${papel}")`);
  if (!a.capacidades.length) {
    problemas.push(`${onde} › capacidades: declare pelo menos uma capacidade; é a especialidade da receita, e nenhuma outra pode oferecê-la`);
  }
  const pedidas = new Set<Permissao>(manifesto.permissions);
  const usadas = new Set<Permissao>(PERMISSOES_BASICAS);
  for (const f of a.ferramentas) {
    const precisa = PERMISSAO_DA_FERRAMENTA[f];
    if (!precisa) {
      problemas.push(`${onde} › ferramentas: "${f}" não é uma ferramenta do hub`);
      continue;
    }
    usadas.add(precisa);
    if (!pedidas.has(precisa)) {
      problemas.push(`manifest.json › permissions: a ferramenta ${f} precisa da permissão ${precisa} (${PERMISSOES[precisa].toLowerCase()})`);
    }
  }
  for (const p of pedidas) {
    if (!usadas.has(p)) avisos.push(`manifest.json › permissions: ${p} foi pedida, mas nenhuma ferramenta da receita usa`);
  }
  return { ok: problemas.length === 0, problemas, avisos, valor: a };
}

/** Um pacote de agente inteiro: manifesto + definição. */
export function validarPacoteDeAgente(
  manifesto: unknown,
  definicao: unknown,
  opcoes: OpcoesDeValidacao = {},
): Resultado<{ manifesto: Manifesto; agente: Arquetipo }> {
  const m = validarManifesto(manifesto, opcoes);
  if (!m.valor) return { ok: false, problemas: m.problemas, avisos: m.avisos };
  if (m.valor.type !== "agent") return { ok: false, problemas: [...m.problemas, `manifest.json › type: esperado "agent", veio "${m.valor.type}"`], avisos: m.avisos };
  const d = validarDefinicaoDeAgente(m.valor, definicao);
  const problemas = [...m.problemas, ...d.problemas];
  const avisos = [...m.avisos.filter((a) => !a.startsWith("pacotes do tipo")), ...d.avisos];
  return { ok: problemas.length === 0, problemas, avisos, valor: d.valor ? { manifesto: m.valor, agente: d.valor } : undefined };
}

export interface AgenteDaEquipe {
  /** Id do pacote, para a mensagem. */
  pacote: string;
  nativo: boolean;
  agente: Arquetipo;
}

/**
 * A equipe inteira (D34): cada agente é único e especializado.
 * - Papel único: não existem dois analistas de dados.
 * - Nome de personagem único (sem diferença de maiúsculas), e os reservados ficam com o hub.
 * - Cada capacidade pertence a um agente só; o que se compartilha são skills (etapa 11).
 */
export function validarEquipe(agentes: readonly AgenteDaEquipe[]): Resultado<void> {
  const problemas: string[] = [];
  const papeis = new Map<string, string>();
  const nomes = new Map<string, string>();
  const capacidades = new Map<string, string>();
  for (const { pacote, nativo, agente } of agentes) {
    const papel = papeis.get(agente.id);
    if (papel) problemas.push(`${pacote}: o papel "${agente.id}" já é de ${papel}. Cada papel tem uma receita só.`);
    else papeis.set(agente.id, pacote);

    const nome = agente.personagem.nome.trim().toLowerCase();
    const dono = nomes.get(nome);
    if (dono) problemas.push(`${pacote}: o nome ${agente.personagem.nome} já é de ${dono}.`);
    else nomes.set(nome, pacote);
    if (!nativo && NOMES_RESERVADOS.some((r) => r.toLowerCase() === nome)) {
      problemas.push(`${pacote}: o nome ${agente.personagem.nome} é reservado ao hub.`);
    }

    for (const c of agente.capacidades) {
      const de = capacidades.get(c);
      if (de) problemas.push(`${pacote}: a capacidade ${c} já é de ${de}. Cada capacidade tem um dono; para compartilhar um jeito de fazer, use uma skill.`);
      else capacidades.set(c, pacote);
    }
  }
  return { ok: problemas.length === 0, problemas, avisos: [] };
}
