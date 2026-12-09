/**
 * O gerenciador de pacotes do hub (Etapa 12, D78; arquitetura v0.3 §6.13, §8.10, §8.12–8.14).
 *
 * Instala agentes e skills de fora da equipe nativa, de duas fontes:
 * - uma pasta (modo de desenvolvimento): o hub lê a pasta onde ela está; "Recarregar" relê;
 * - um `.hubpkg` (distribuição): conferido (hubpkg.ts) e extraído em `<dados>/pacotes/<id>/<versão>`.
 *
 * Regras:
 * - Nada fica ativo sem a pessoa ver e aprovar as permissões que o pacote pede. Uma versão nova
 *   (ou uma pasta relida) que pede mais fica parada até a pessoa aprovar o que é novo.
 * - Dependências por faixa de versão: um pacote só entra se o que ele pede está instalado numa
 *   versão que serve; desativar, remover ou voltar a versão não pode quebrar quem depende.
 * - Toda mudança é simulada antes (a equipe inteira é montada de novo, com as mesmas regras dos
 *   nativos: papel, nome e capacidades únicos, skills presentes). Se não fecha, nada muda.
 * - Os nativos ficam de fora deste registro: não se desativam nem se removem.
 * - Remover apaga os arquivos do pacote e as permissões, nunca o trabalho: as tarefas, os
 *   resultados, o histórico e o agente na equipe (com a memória dele) ficam.
 * - Um pacote com defeito não derruba o hub: fica marcado com o problema e o resto carrega.
 *
 * Etapa 13 (D79): tools e integrations trazem código. Além das permissões, a pessoa confirma que
 * confia no pacote (uma vez; vale para as versões seguintes), escolhe quais cargos recebem as
 * ferramentas e digita as credenciais que a definição declarou (guardadas no cofre). Quem roda o
 * código é o isolado.ts, num processo separado.
 */
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, resolve, sep } from "node:path";
import {
  comparar,
  temCodigo,
  lerVersao,
  type Manifesto,
  PERMISSOES,
  type Permissao,
  PUBLICADOR_NATIVO,
  satisfaz,
  validarManifesto,
} from "@hubagentes/contratos";
import {
  analisarPacoteDeAgente,
  analisarPacoteDeCodigo,
  analisarPacoteDeSkill,
  type Catalogo,
  ErroHub,
  montarEquipe,
  type PacoteDeAgente,
  type PacoteDeCodigo,
  type PacoteDeSkill,
  substituirCatalogo,
} from "@hubagentes/nucleo";
import { arquivosDaPasta, lerNativos, type PacotesNativos } from "@hubagentes/nucleo/node";
import type { Armazem } from "./armazem";
import { type Cofre, chaveDaCredencial } from "./cofre";
import { ARQUIVO_DE_ASSINATURA, ARQUIVO_DE_HASHES, EXTENSAO_HUBPKG, type HubpkgLido, Integridade, lerHubpkg, sha256 } from "./hubpkg";
import type { Isolamento, PacoteDeCodigoAtivo } from "./isolado";

export type TipoInstalavel = "agent" | "skill" | "tool" | "integration";
export type OrigemDoPacote = "pasta" | "arquivo";
export type EstadoDoPacote = "ativo" | "desativado" | "pendente" | "com_problema";
export type AcaoNoPacote = "ativar" | "desativar" | "voltar" | "recarregar" | "remover";

/**
 * Pede o consentimento da pessoa: o pacote quer permissões que ela ainda não deu, ou roda código
 * e ela ainda não disse que confia nele (Etapa 13).
 */
export class PrecisaDeConsentimento extends ErroHub {
  constructor(
    readonly id: string,
    readonly precisa: readonly Permissao[],
    readonly confianca = false,
  ) {
    super(
      precisa.length
        ? `O pacote ${id} pede permissões que você ainda não aprovou: ${precisa.join(", ")}.`
        : `O pacote ${id} roda código no seu computador: confirme que você confia nele.`,
    );
  }
}

interface LinhaPacote {
  id: string;
  tipo: TipoInstalavel;
  nome: string;
  publicador: string;
  versao: string;
  estado: "ativo" | "desativado";
  origem: OrigemDoPacote;
  caminho: string;
  chave: string | null;
  instalado_em: string;
  atualizado_em: string;
}

interface LinhaCodigo {
  pacote_id: string;
  confiado_em: string;
  /** JSON com os cargos escolhidos; NULL = o padrão (os agentes que dependem do pacote). */
  cargos: string | null;
  /** JSON com as credenciais guardadas no cofre (para apagar ao remover). */
  credenciais: string;
}

interface LinhaVersao {
  pacote_id: string;
  versao: string;
  origem: OrigemDoPacote;
  caminho: string;
  hash: string | null;
  chave: string | null;
  permissoes: string;
  instalada_em: string;
}

/** Um pacote lido e validado (do disco ou de um .hubpkg ainda na memória). */
interface Lido {
  manifesto: Manifesto;
  agente?: PacoteDeAgente | undefined;
  skill?: PacoteDeSkill | undefined;
  codigo?: PacoteDeCodigo | undefined;
  avisos: string[];
}

interface Candidato {
  id: string;
  lido: Lido;
}

export interface DependenciaDoPacote {
  id: string;
  tipo: "skills" | "tools" | "integrations" | "agents";
  faixa: string;
  ok: boolean;
  /** A versão que está instalada (nativa ou não), se há. */
  instalada?: string | undefined;
}

export interface PermissaoDoPacote {
  id: Permissao;
  texto: string;
  /** No exame: ainda não aprovada. Na lista: aprovada. */
  nova?: boolean;
  aprovada?: boolean;
}

/** Etapa 13: o que o código de um pacote declara e o que este computador garante. */
export interface ResumoDoCodigo {
  ferramentas: { nome: string; titulo: string; descricao: string; acesso: "ler" | "escrever" | "enviar" }[];
  limites: { tempo_s: number; memoria_mb: number };
  rede: string[];
  credenciais: { id: string; rotulo: string; variavel: string; guardada?: boolean }[];
  isolamento: {
    /** Sem o modelo de permissões do Node, o código não roda. */
    arquivos: boolean;
    /** Quem segura a rede: o sistema (sem rede declarada, no Linux) ou a guarda dentro do processo. */
    rede: "sistema" | "guarda";
  };
}

/** O que a tela de consentimento mostra antes de instalar. */
export interface Exame {
  ok: boolean;
  fonte: { pasta: string } | { token: string; nome: string };
  pacote?: {
    id: string;
    nome: string;
    tipo: string;
    versao: string;
    publicador: { id: string; nome: string };
    descricao?: string | undefined;
    agente?: { cargo: string; nome: string; personagem: string } | undefined;
    skill?: { nome: string; descricao: string } | undefined;
  };
  /** Etapa 13: tools e integrations. `confiado`: a pessoa já confia neste pacote (atualização). */
  codigo?: (ResumoDoCodigo & { confiado: boolean }) | undefined;
  acao?: "instalar" | "atualizar" | "reinstalar";
  versao_atual?: string | undefined;
  permissoes: PermissaoDoPacote[];
  dependencias: DependenciaDoPacote[];
  assinatura: { estado: "assinado" | "sem_assinatura" | "pasta"; chave?: string | undefined };
  problemas: string[];
  avisos: string[];
}

export interface InfoDePacote {
  id: string;
  nome: string;
  tipo: TipoInstalavel;
  versao: string;
  publicador: { id: string; nome: string };
  descricao?: string | undefined;
  origem: OrigemDoPacote;
  /** A pasta de desenvolvimento (só na origem "pasta"). */
  pasta?: string | undefined;
  estado: EstadoDoPacote;
  problemas: string[];
  avisos: string[];
  permissoes: PermissaoDoPacote[];
  pendentes: Permissao[];
  versoes: { versao: string; instalada_em: string; atual: boolean }[];
  /** A versão para onde "Voltar" leva. */
  anterior?: string | undefined;
  dependencias: DependenciaDoPacote[];
  /** Pacotes ativos que dependem deste. */
  dependentes: string[];
  assinatura?: { chave: string } | undefined;
  agente?: { cargo: string; nome: string; personagem: string } | undefined;
  skill?: { nome: string } | undefined;
  /** Etapa 13: o código, quem usa as ferramentas e as credenciais (só se estão guardadas). */
  codigo?:
    | (ResumoDoCodigo & {
        confiado_em?: string | undefined;
        /** Os cargos que recebem as ferramentas. */
        cargos: string[];
        /** A escolha é a padrão (os agentes que dependem do pacote)? */
        cargos_padrao: boolean;
        /** O último problema ao rodar o código, se houve. */
        problema?: string | undefined;
      })
    | undefined;
  instalado_em: string;
  atualizado_em: string;
  eventos: { em: string; acao: string; versao?: string | undefined; texto: string }[];
}

export interface PacoteNativo {
  id: string;
  nome: string;
  tipo: TipoInstalavel;
  versao: string;
}

/** Os arquivos de um pacote ativo, para o painel montar a mesma equipe que o hub. */
export interface ConteudoDePacote {
  id: string;
  /** Só agentes e skills: os pacotes com código não mudam a equipe que o painel monta. */
  tipo: "agent" | "skill";
  arquivos: Record<string, string>;
}

export interface OpcoesExtensoes {
  armazem: Armazem;
  /** O catálogo que o hub usa: é trocado no lugar (substituirCatalogo) a cada mudança. */
  catalogo: Catalogo;
  /** Os pacotes nativos (padrão: as pastas do repositório; o app desktop passa as dele). */
  nativos?: () => Promise<PacotesNativos> | PacotesNativos;
  /** Chamado depois de cada mudança (o servidor avisa o painel). */
  aoMudar?: () => void;
  /** Etapa 13: onde ficam as credenciais dos pacotes com código. */
  cofre?: Cofre;
  /** Etapa 13: o que este computador garante ao rodar código (isolado.ts). */
  isolamento?: () => Isolamento;
  /** Etapa 13: o último problema ao rodar cada pacote com código. */
  problemasDoCodigo?: () => Record<string, string>;
  agora?: () => Date;
}

const ARQUIVOS_DE_TEXTO = /\.(json|md|ya?ml|txt|csv)$/i;
/** Versões guardadas por pacote, para voltar: a atual e as duas anteriores. */
const VERSOES_GUARDADAS = 3;
/** Um .hubpkg recebido e ainda não instalado some depois de uma hora. */
const VALIDADE_DO_RECEBIDO = 60 * 60 * 1000;
const ID_SEGURO = /^[a-z][a-z0-9-]*(\.[a-z0-9][a-z0-9-]*){3,}$/;

const detalhes = (erro: unknown): string[] =>
  erro instanceof ErroHub ? (erro.detalhes.length ? [...erro.detalhes] : [erro.message]) : [erro instanceof Error ? erro.message : String(erro)];
const primeiraLinha = (erro: unknown) => (erro instanceof Error ? erro.message.split("\n")[0]! : String(erro));
/** Para a tela de consentimento: a frase do erro e, embaixo, cada problema. */
const problemasDoErro = (erro: unknown): string[] =>
  erro instanceof ErroHub && erro.detalhes.length ? [primeiraLinha(erro), ...erro.detalhes] : detalhes(erro);

/** Lê e valida um pacote de agente ou skill (as mesmas funções dos nativos, com nativo = não). */
function lerPacote(arquivos: { ler(c: string): string | undefined; listar(): string[] }, origem: string): Lido {
  const texto = arquivos.ler("manifest.json");
  if (texto === undefined) throw new ErroHub(`${origem}: falta o manifest.json`);
  let dados: unknown;
  try {
    dados = JSON.parse(texto);
  } catch {
    throw new ErroHub(`${origem}: o manifest.json não é um JSON válido`);
  }
  const tipo = (dados as { type?: unknown } | null)?.type;
  if (tipo === "agent") {
    const p = analisarPacoteDeAgente(arquivos, origem, { nativo: false });
    return { manifesto: p.manifesto, agente: p, avisos: p.avisos };
  }
  if (tipo === "skill") {
    const p = analisarPacoteDeSkill(arquivos, origem, { nativo: false });
    return { manifesto: p.manifesto, skill: p, avisos: p.avisos };
  }
  if (typeof tipo === "string" && temCodigo(tipo)) {
    const p = analisarPacoteDeCodigo(arquivos, origem, { nativo: false });
    return { manifesto: p.manifesto, codigo: p, avisos: p.avisos };
  }
  const m = validarManifesto(dados, { nativo: false });
  throw new ErroHub(`${origem}: esta versão do hub instala agentes, skills, tools e integrações`, [
    ...m.problemas,
    ...(typeof tipo === "string" ? [`pacotes do tipo ${tipo} ainda não se instalam`] : []),
  ]);
}

/** Lê um pacote da memória (um .hubpkg conferido). */
function arquivosDaMemoria(mapa: ReadonlyMap<string, Uint8Array>) {
  const decodificador = new TextDecoder("utf-8", { fatal: false });
  return {
    ler: (c: string) => {
      const b = mapa.get(c);
      return b ? decodificador.decode(b) : undefined;
    },
    listar: () => [...mapa.keys()],
  };
}

const TIPOS_DE_DEPENDENCIA = ["skills", "agents", "tools", "integrations"] as const;

/** Cada dependência do manifesto contra o que está disponível (id → versão). */
function dependenciasDe(m: Manifesto, disponiveis: ReadonlyMap<string, string>): DependenciaDoPacote[] {
  return TIPOS_DE_DEPENDENCIA.flatMap((tipo) =>
    Object.entries(m.dependencies[tipo]).map(([id, faixa]) => {
      const instalada = disponiveis.get(id);
      return { id, tipo, faixa, instalada, ok: instalada !== undefined && satisfaz(instalada, faixa) };
    }),
  );
}

function faltas(m: Manifesto, disponiveis: ReadonlyMap<string, string>): string[] {
  return dependenciasDe(m, disponiveis)
    .filter((d) => !d.ok)
    .map((d) =>
      d.instalada
        ? `precisa de ${d.id} na faixa ${d.faixa}, e a instalada é a ${d.instalada}`
        : `precisa de ${d.id} (${d.faixa}), que não está instalado (ou está desativado)`,
    );
}

const permissoesPedidas = (m: Manifesto): Permissao[] => [...m.permissions];
const textoDa = (p: Permissao): PermissaoDoPacote => ({ id: p, texto: PERMISSOES[p] });

/**
 * Monta a equipe: os nativos e, um a um, os candidatos que fecham (dependências e regras da
 * equipe). Quem não fecha fica de fora com o motivo. Repete até ninguém mais entrar, para a
 * ordem de instalação não importar.
 */
function montar(nativos: PacotesNativos, candidatos: readonly Candidato[]) {
  const aceitos: Candidato[] = [];
  const problemas = new Map<string, string[]>();
  const disponiveis = new Map<string, string>([
    ...nativos.agentes.map((p) => [p.manifesto.id, p.manifesto.version] as const),
    ...nativos.skills.map((p) => [p.manifesto.id, p.manifesto.version] as const),
  ]);
  const equipe = (lista: readonly Candidato[]) =>
    montarEquipe(
      [...nativos.agentes, ...lista.flatMap((c) => (c.lido.agente ? [c.lido.agente] : []))],
      [...nativos.skills, ...lista.flatMap((c) => (c.lido.skill ? [c.lido.skill] : []))],
    );
  let restantes = [...candidatos];
  let entrou = true;
  while (entrou && restantes.length) {
    entrou = false;
    for (const c of [...restantes]) {
      const falta = faltas(c.lido.manifesto, disponiveis);
      if (falta.length) {
        problemas.set(c.id, falta);
        continue;
      }
      try {
        equipe([...aceitos, c]);
      } catch (erro) {
        problemas.set(c.id, detalhes(erro));
        continue;
      }
      aceitos.push(c);
      disponiveis.set(c.id, c.lido.manifesto.version);
      problemas.delete(c.id);
      restantes = restantes.filter((r) => r !== c);
      entrou = true;
    }
  }
  return { catalogo: equipe(aceitos), aceitos: new Set(aceitos.map((c) => c.id)), problemas, disponiveis };
}

export function criarExtensoes(op: OpcoesExtensoes) {
  const db = op.armazem.db;
  const agora = () => (op.agora?.() ?? new Date()).toISOString();
  const pasta = join(op.armazem.pasta, "pacotes");
  const pastaRecebidos = join(pasta, ".recebidos");
  let nativos: PacotesNativos | undefined;
  const obterNativos = async () => (nativos ??= await (op.nativos?.() ?? lerNativos()));

  /** O estado da última carga: o que cada pacote instalado é agora. */
  let lidos = new Map<string, { lido?: Lido; problemas: string[]; pendentes: Permissao[]; confiar: boolean }>();
  let aceitos = new Set<string>();
  let disponiveis = new Map<string, string>();
  /** Alguma vez trocou o catálogo? Sem pacotes instalados, o catálogo do hub fica como veio. */
  let trocou = false;

  const linhas = () => db.prepare("SELECT * FROM pacotes ORDER BY instalado_em, id").all() as unknown as LinhaPacote[];
  const linha = (id: string) => db.prepare("SELECT * FROM pacotes WHERE id = ?").get(id) as unknown as LinhaPacote | undefined;
  const versoesDe = (id: string) => db.prepare("SELECT * FROM pacote_versoes WHERE pacote_id = ?").all(id) as unknown as LinhaVersao[];
  const aprovadas = (id: string) =>
    new Set((db.prepare("SELECT permissao FROM pacote_permissoes WHERE pacote_id = ?").all(id) as { permissao: Permissao }[]).map((r) => r.permissao));
  const registrar = (id: string, acao: string, versao: string | undefined, texto: string) =>
    db.prepare("INSERT INTO eventos_pacote (pacote_id, em, acao, versao, texto) VALUES (?, ?, ?, ?, ?)").run(id, agora(), acao, versao ?? null, texto);
  const subirRevisao = () =>
    db
      .prepare("INSERT INTO meta (chave, valor) VALUES ('pacotes_rev', '1') ON CONFLICT(chave) DO UPDATE SET valor = CAST(CAST(valor AS INTEGER) + 1 AS TEXT)")
      .run();
  const revisao = () => Number((db.prepare("SELECT valor FROM meta WHERE chave = 'pacotes_rev'").get() as { valor: string } | undefined)?.valor ?? 0);
  // Etapa 13: a confiança, quem usa as ferramentas e as credenciais de um pacote com código.
  const codigoDe = (id: string) => db.prepare("SELECT * FROM pacote_codigo WHERE pacote_id = ?").get(id) as unknown as LinhaCodigo | undefined;
  const confiado = (id: string) => codigoDe(id) !== undefined;
  const credenciaisGuardadas = (id: string) => new Set(JSON.parse(codigoDe(id)?.credenciais ?? "[]") as string[]);
  const nomeDoCargo = (cargo: string) => op.catalogo.get(cargo)?.personagem.nome ?? cargo;

  /** Lê um pacote instalado do disco. No .hubpkg extraído, confere os hashes de novo. */
  function lerInstalado(l: Pick<LinhaPacote, "id" | "origem" | "caminho">): Lido {
    if (!existsSync(l.caminho)) {
      throw new ErroHub(l.origem === "pasta" ? `A pasta ${l.caminho} não existe mais.` : "Os arquivos do pacote sumiram da pasta de dados.");
    }
    const base = realpathSync(l.caminho);
    const arquivos = arquivosDaPasta(base);
    if (l.origem === "arquivo") {
      const texto = arquivos.ler(ARQUIVO_DE_HASHES);
      const r = texto ? Integridade.safeParse(JSON.parse(texto)) : undefined;
      if (!r?.success) throw new ErroHub(`Falta o ${ARQUIVO_DE_HASHES} do pacote instalado.`);
      const mudados = Object.entries(r.data.files)
        .filter(([nome, hash]) => {
          try {
            return sha256(readFileSync(join(base, nome))) !== hash;
          } catch {
            return true;
          }
        })
        .map(([nome]) => nome);
      if (mudados.length) throw new ErroHub("Os arquivos do pacote mudaram depois de instalados", mudados.map((n) => `${n} não confere com o hash`));
    }
    const lido = lerPacote(arquivos, l.id);
    if (lido.manifesto.id !== l.id) throw new ErroHub(`O manifesto agora diz ${lido.manifesto.id}, não ${l.id}.`);
    return lido;
  }

  /** Relê tudo do disco e troca o catálogo do hub. */
  async function carregar(): Promise<void> {
    const todos = linhas();
    if (!todos.length && !trocou) {
      lidos = new Map();
      aceitos = new Set();
      return;
    }
    const nat = await obterNativos();
    const novos = new Map<string, { lido?: Lido; problemas: string[]; pendentes: Permissao[]; confiar: boolean }>();
    const candidatos: Candidato[] = [];
    for (const l of todos) {
      try {
        const lido = lerInstalado(l);
        const dadas = aprovadas(l.id);
        const pendentes = permissoesPedidas(lido.manifesto).filter((p) => !dadas.has(p));
        const confiar = !!lido.codigo && !confiado(l.id);
        novos.set(l.id, { lido, problemas: [], pendentes, confiar });
        if (l.estado === "ativo" && !pendentes.length && !confiar) candidatos.push({ id: l.id, lido });
      } catch (erro) {
        novos.set(l.id, { problemas: detalhes(erro), pendentes: [], confiar: false });
      }
    }
    const r = montar(nat, candidatos);
    for (const [id, p] of r.problemas) novos.get(id)!.problemas.push(...p);
    lidos = novos;
    aceitos = r.aceitos;
    disponiveis = r.disponiveis;
    substituirCatalogo(op.catalogo, r.catalogo);
    trocou = true;
  }

  /** Os candidatos de agora (ativos, aprovados e lidos), com uma troca aplicada. */
  function candidatosCom(troca?: { id: string; lido?: Lido | undefined }): Candidato[] {
    const lista: Candidato[] = [];
    for (const l of linhas()) {
      if (troca && l.id === troca.id) continue;
      const atual = lidos.get(l.id);
      if (l.estado === "ativo" && atual?.lido && !atual.pendentes.length && !atual.confiar) lista.push({ id: l.id, lido: atual.lido });
    }
    if (troca?.lido) lista.push({ id: troca.id, lido: troca.lido });
    return lista;
  }

  /** Simula a equipe com uma troca. Devolve os problemas (do pacote e de quem deixaria de funcionar). */
  async function simular(troca: { id: string; lido?: Lido | undefined }): Promise<string[]> {
    const r = montar(await obterNativos(), candidatosCom(troca));
    const problemas: string[] = [];
    if (troca.lido && !r.aceitos.has(troca.id)) problemas.push(...(r.problemas.get(troca.id) ?? ["o pacote não fecha com a equipe"]));
    for (const id of aceitos) {
      if (id === troca.id || r.aceitos.has(id)) continue;
      problemas.push(`${id} deixaria de funcionar: ${(r.problemas.get(id) ?? []).join("; ") || "depende deste pacote"}`);
    }
    return problemas;
  }

  // ── a fonte de uma instalação: uma pasta ou um .hubpkg recebido ──

  type Fonte = { pasta: string } | { token: string };
  interface Aberto {
    fonte: Exame["fonte"];
    origem: OrigemDoPacote;
    lido?: Lido;
    hubpkg?: HubpkgLido;
    pasta?: string;
    erro?: string[];
  }

  function caminhoDoRecebido(token: string) {
    if (!/^[0-9a-f-]{36}$/.test(token)) throw new ErroHub("Esse arquivo recebido não existe mais. Escolha o .hubpkg de novo.");
    return join(pastaRecebidos, `${token}${EXTENSAO_HUBPKG}`);
  }

  function abrir(fonte: Fonte): Aberto {
    if ("token" in fonte) {
      const caminho = caminhoDoRecebido(fonte.token);
      if (!existsSync(caminho)) throw new ErroHub("Esse arquivo recebido não existe mais. Escolha o .hubpkg de novo.");
      const nome = (() => {
        try {
          return readFileSync(`${caminho}.nome`, "utf8");
        } catch {
          return `pacote${EXTENSAO_HUBPKG}`;
        }
      })();
      const aberto: Aberto = { fonte: { token: fonte.token, nome }, origem: "arquivo" };
      try {
        aberto.hubpkg = lerHubpkg(new Uint8Array(readFileSync(caminho)));
        aberto.lido = lerPacote(arquivosDaMemoria(aberto.hubpkg.arquivos), nome);
        const { integridade } = aberto.hubpkg;
        if (integridade.package !== aberto.lido.manifesto.id || integridade.version !== aberto.lido.manifesto.version) {
          throw new ErroHub(`O ${ARQUIVO_DE_HASHES} diz ${integridade.package} ${integridade.version}, e o manifesto, ${aberto.lido.manifesto.id} ${aberto.lido.manifesto.version}.`);
        }
      } catch (erro) {
        aberto.erro = problemasDoErro(erro);
      }
      return aberto;
    }
    const bruto = fonte.pasta.trim();
    if (!bruto || !isAbsolute(bruto)) throw new ErroHub("Diga o caminho completo da pasta do pacote (por exemplo, /home/voce/meu-agente).");
    const aberto: Aberto = { fonte: { pasta: bruto }, origem: "pasta" };
    try {
      if (!existsSync(bruto) || !statSync(bruto).isDirectory()) throw new ErroHub(`A pasta ${bruto} não existe.`);
      const real = realpathSync(bruto);
      if (!existsSync(join(real, "manifest.json"))) throw new ErroHub(`A pasta ${bruto} não tem um manifest.json: não é um pacote.`);
      aberto.pasta = real;
      aberto.lido = lerPacote(arquivosDaPasta(real), bruto);
    } catch (erro) {
      aberto.erro = problemasDoErro(erro);
    }
    return aberto;
  }

  async function examinarAberto(a: Aberto): Promise<Exame> {
    const exame: Exame = {
      ok: false,
      fonte: a.fonte,
      permissoes: [],
      dependencias: [],
      assinatura: a.origem === "pasta" ? { estado: "pasta" } : a.hubpkg?.assinatura ? { estado: "assinado", chave: a.hubpkg.assinatura.chave } : { estado: "sem_assinatura" },
      problemas: [...(a.erro ?? [])],
      avisos: [],
    };
    if (!a.lido) return exame;
    const m = a.lido.manifesto;
    const ag = a.lido.agente?.agente;
    exame.pacote = {
      id: m.id,
      nome: m.name,
      tipo: m.type,
      versao: m.version,
      publicador: { id: m.publisher.id, nome: m.publisher.name },
      descricao: m.description,
      agente: ag ? { cargo: ag.id, nome: ag.nome, personagem: ag.personagem.nome } : undefined,
      skill: a.lido.skill ? { nome: a.lido.skill.cabecalho.name, descricao: a.lido.skill.cabecalho.description } : undefined,
    };
    exame.avisos.push(...a.lido.avisos);
    if (a.lido.codigo) {
      exame.codigo = { ...resumoDoCodigo(a.lido.codigo), confiado: linha(m.id) !== undefined && confiado(m.id) };
      if (!exame.codigo.isolamento.arquivos) {
        exame.avisos.push("Este computador não consegue isolar o código (o Node do hub não tem o modelo de permissões): o pacote instala, mas as ferramentas ficam paradas.");
      }
    }
    await obterNativos();
    if (nativos!.agentes.some((p) => p.manifesto.id === m.id) || nativos!.skills.some((p) => p.manifesto.id === m.id) || m.publisher.id === PUBLICADOR_NATIVO) {
      exame.problemas.push("Este é um pacote nativo do hub: ele já vem instalado e é protegido.");
    }
    const atual = linha(m.id);
    const dadas = atual ? aprovadas(m.id) : new Set<Permissao>();
    exame.permissoes = permissoesPedidas(m).map((p) => ({ ...textoDa(p), nova: !dadas.has(p) }));
    exame.dependencias = dependenciasDe(m, disponiveisAgora());

    if (!atual) exame.acao = "instalar";
    else {
      exame.versao_atual = atual.versao;
      const [nova, velha] = [lerVersao(m.version)!, lerVersao(atual.versao)!];
      const ordem = comparar(nova, velha);
      if (atual.origem !== a.origem) {
        exame.problemas.push(
          `Este pacote já está instalado de ${atual.origem === "pasta" ? "uma pasta" : "um arquivo .hubpkg"}. Remova antes para instalar de ${a.origem === "pasta" ? "uma pasta" : "um arquivo"}.`,
        );
      } else if (a.origem === "pasta") {
        exame.acao = ordem === 0 ? "reinstalar" : "atualizar";
      } else if (ordem > 0) exame.acao = "atualizar";
      else if (ordem === 0) {
        const mesma = versoesDe(m.id).find((v) => v.versao === m.version);
        if (mesma?.hash && mesma.hash !== a.hubpkg!.hash) exame.problemas.push(`A versão ${m.version} já está instalada com outro conteúdo. Aumente a versão do pacote.`);
        else exame.acao = "reinstalar";
      } else {
        exame.problemas.push(`Esta versão (${m.version}) é mais antiga que a instalada (${atual.versao}). Para voltar, use "Voltar à versão anterior" na página Extensões.`);
      }
      // A chave de quem assina não muda por baixo dos panos (confiança no primeiro uso).
      if (a.origem === "arquivo" && atual.chave) {
        const nova = a.hubpkg?.assinatura?.chave;
        if (!nova) exame.problemas.push(`A versão instalada veio assinada (chave ${atual.chave}) e esta não veio. O hub não troca um pacote assinado por um sem assinatura.`);
        else if (nova !== atual.chave) {
          exame.problemas.push(`Este arquivo foi assinado com outra chave (${nova}; a instalada usa ${atual.chave}). Se você confia na chave nova, remova o pacote e instale de novo.`);
        }
      } else if (a.origem === "arquivo" && atual && !atual.chave && a.hubpkg?.assinatura) {
        exame.avisos.push("A partir desta versão o pacote vem assinado: as próximas precisam da mesma chave.");
      }
    }
    if (!exame.problemas.length) exame.problemas.push(...(await simular({ id: m.id, lido: a.lido })));
    exame.ok = exame.problemas.length === 0;
    return exame;
  }

  const isolamentoAgora = (): Isolamento => op.isolamento?.() ?? { arquivos: false, redeDoSistema: false };

  function resumoDoCodigo(c: PacoteDeCodigo): ResumoDoCodigo {
    const d = c.definicao;
    const iso = isolamentoAgora();
    return {
      ferramentas: d.ferramentas.map((f) => ({ nome: f.nome, titulo: f.titulo, descricao: f.descricao, acesso: f.acesso })),
      limites: { tempo_s: d.limites.tempo_s, memoria_mb: d.limites.memoria_mb },
      rede: [...d.rede],
      credenciais: d.credenciais.map((x) => ({ id: x.id, rotulo: x.rotulo, variavel: x.variavel })),
      isolamento: { arquivos: iso.arquivos, rede: !d.rede.length && iso.redeDoSistema ? "sistema" : "guarda" },
    };
  }

  /** Os cargos que recebem as ferramentas: os escolhidos, ou os agentes ativos que dependem do pacote. */
  function cargosDe(id: string): { cargos: string[]; padrao: boolean } {
    const c = codigoDe(id);
    if (c?.cargos) return { cargos: (JSON.parse(c.cargos) as string[]).filter((x) => op.catalogo.has(x)), padrao: false };
    const cargos = linhas()
      .filter((o) => aceitos.has(o.id))
      .flatMap((o) => {
        const l = lidos.get(o.id)?.lido;
        return l?.agente && (id in l.manifesto.dependencies.tools || id in l.manifesto.dependencies.integrations) ? [l.agente.agente.id] : [];
      });
    return { cargos, padrao: true };
  }

  const disponiveisAgora = () => {
    if (disponiveis.size || !nativos) return disponiveis;
    return new Map<string, string>([
      ...nativos.agentes.map((p) => [p.manifesto.id, p.manifesto.version] as const),
      ...nativos.skills.map((p) => [p.manifesto.id, p.manifesto.version] as const),
    ]);
  };

  /** Guarda um .hubpkg recebido do painel, para examinar e depois instalar sem mandar de novo. */
  async function receber(bytes: Uint8Array, nome: string): Promise<Exame> {
    mkdirSync(pastaRecebidos, { recursive: true });
    for (const velho of readdirSync(pastaRecebidos)) {
      const caminho = join(pastaRecebidos, velho);
      try {
        if (Date.now() - statSync(caminho).mtimeMs > VALIDADE_DO_RECEBIDO) rmSync(caminho, { force: true });
      } catch {
        // já foi
      }
    }
    const token = randomUUID();
    const caminho = caminhoDoRecebido(token);
    writeFileSync(caminho, bytes);
    writeFileSync(`${caminho}.nome`, nome.slice(0, 200));
    return examinarAberto(abrir({ token }));
  }

  function descartar(token: string) {
    const caminho = caminhoDoRecebido(token);
    rmSync(caminho, { force: true });
    rmSync(`${caminho}.nome`, { force: true });
  }

  /** Guarda as permissões aprovadas: exatamente as que a versão pede (as de antes mantêm a data). */
  function gravarPermissoes(id: string, pedidas: readonly Permissao[]) {
    const antes = new Map(
      (db.prepare("SELECT permissao, aprovada_em FROM pacote_permissoes WHERE pacote_id = ?").all(id) as { permissao: string; aprovada_em: string }[]).map((r) => [
        r.permissao,
        r.aprovada_em,
      ]),
    );
    db.prepare("DELETE FROM pacote_permissoes WHERE pacote_id = ?").run(id);
    const inserir = db.prepare("INSERT INTO pacote_permissoes (pacote_id, permissao, aprovada_em) VALUES (?, ?, ?)");
    for (const p of pedidas) inserir.run(id, p, antes.get(p) ?? agora());
  }

  function gravarDependencias(m: Manifesto) {
    db.prepare("DELETE FROM pacote_dependencias WHERE pacote_id = ? AND versao = ?").run(m.id, m.version);
    const inserir = db.prepare("INSERT INTO pacote_dependencias (pacote_id, versao, tipo, dependencia, faixa) VALUES (?, ?, ?, ?, ?)");
    for (const tipo of TIPOS_DE_DEPENDENCIA) for (const [dep, faixa] of Object.entries(m.dependencies[tipo])) inserir.run(m.id, m.version, tipo, dep, faixa);
  }

  /**
   * Consentimento: tudo o que a versão pede precisa estar aprovado agora ou antes; e, se o pacote
   * roda código, a pessoa confia nele (agora ou antes).
   */
  function conferirConsentimento(id: string, pedidas: readonly Permissao[], dadasAgora: readonly string[] | undefined, lido: Lido, confiar?: boolean) {
    const antes = linha(id) ? aprovadas(id) : new Set<Permissao>();
    const agoraDadas = new Set(dadasAgora ?? []);
    const faltam = pedidas.filter((p) => !antes.has(p) && !agoraDadas.has(p));
    const semConfianca = !!lido.codigo && !(linha(id) && confiado(id)) && !confiar;
    if (faltam.length || semConfianca) throw new PrecisaDeConsentimento(id, faltam, semConfianca);
  }

  /** Guarda a confiança (uma vez por pacote; vale para as versões seguintes, até remover). */
  function gravarConfianca(id: string, versao: string, lido: Lido) {
    if (!lido.codigo || confiado(id)) return;
    db.prepare("INSERT INTO pacote_codigo (pacote_id, confiado_em, cargos, credenciais) VALUES (?, ?, NULL, '[]')").run(id, agora());
    registrar(id, "confiou", versao, "Você confirmou que confia no código deste pacote");
  }

  /** Extrai um .hubpkg conferido em <dados>/pacotes/<id>/<versão> (numa pasta temporária, depois troca). */
  function extrairPacote(h: HubpkgLido, m: Manifesto): string {
    if (!ID_SEGURO.test(m.id)) throw new ErroHub("Id de pacote inválido.");
    const destino = join(pasta, m.id, m.version);
    if (existsSync(destino)) return destino;
    const temporaria = `${destino}.tmp-${randomUUID()}`;
    try {
      for (const [nome, conteudo] of h.arquivos) {
        const alvo = resolve(temporaria, nome);
        if (!alvo.startsWith(resolve(temporaria) + sep)) throw new ErroHub(`Caminho fora do pacote: ${nome}`);
        mkdirSync(dirname(alvo), { recursive: true });
        writeFileSync(alvo, conteudo);
      }
      writeFileSync(join(temporaria, ARQUIVO_DE_HASHES), h.bytesDaIntegridade);
      if (h.assinatura) writeFileSync(join(temporaria, ARQUIVO_DE_ASSINATURA), h.assinatura.bytes);
      renameSync(temporaria, destino);
    } catch (erro) {
      rmSync(temporaria, { recursive: true, force: true });
      throw erro;
    }
    return destino;
  }

  /** Guarda só as últimas versões de um pacote instalado de arquivo (a ativa sempre fica). */
  function podar(id: string, ativa: string) {
    const velhas = versoesDe(id)
      .filter((v) => v.origem === "arquivo" && v.versao !== ativa)
      .sort((a, b) => comparar(lerVersao(b.versao)!, lerVersao(a.versao)!))
      .slice(VERSOES_GUARDADAS - 1);
    for (const v of velhas) {
      rmSync(join(pasta, id, v.versao), { recursive: true, force: true });
      db.prepare("DELETE FROM pacote_versoes WHERE pacote_id = ? AND versao = ?").run(id, v.versao);
      db.prepare("DELETE FROM pacote_dependencias WHERE pacote_id = ? AND versao = ?").run(id, v.versao);
    }
  }

  async function depoisDeMudar() {
    await carregar();
    op.aoMudar?.();
  }

  /** Instala (ou atualiza) com as permissões que a pessoa aprovou na tela de consentimento. */
  async function instalar(fonte: Fonte, permissoes?: readonly string[], confiar?: boolean): Promise<InfoDePacote> {
    await carregarSePreciso();
    const aberto = abrir(fonte);
    const exame = await examinarAberto(aberto);
    if (!exame.ok || !aberto.lido) throw new ErroHub(`Não dá para instalar ${exame.pacote?.nome ?? "este pacote"}`, exame.problemas);
    const m = aberto.lido.manifesto;
    conferirConsentimento(m.id, permissoesPedidas(m), permissoes, aberto.lido, confiar);
    const atual = linha(m.id);
    const caminho = aberto.origem === "arquivo" ? extrairPacote(aberto.hubpkg!, m) : aberto.pasta!;
    const chave = aberto.origem === "arquivo" ? (aberto.hubpkg!.assinatura?.chave ?? null) : null;
    const quando = agora();
    op.armazem.emLote(() => {
      if (atual) {
        db.prepare("UPDATE pacotes SET nome = ?, versao = ?, estado = 'ativo', caminho = ?, chave = COALESCE(?, chave), atualizado_em = ? WHERE id = ?").run(
          m.name,
          m.version,
          caminho,
          chave,
          quando,
          m.id,
        );
      } else {
        db.prepare(
          "INSERT INTO pacotes (id, tipo, nome, publicador, versao, estado, origem, caminho, chave, instalado_em, atualizado_em) VALUES (?, ?, ?, ?, ?, 'ativo', ?, ?, ?, ?, ?)",
        ).run(m.id, m.type, m.name, m.publisher.id, m.version, aberto.origem, caminho, chave, quando, quando);
      }
      db.prepare(
        "INSERT OR REPLACE INTO pacote_versoes (pacote_id, versao, origem, caminho, hash, chave, permissoes, instalada_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
      ).run(m.id, m.version, aberto.origem, caminho, aberto.hubpkg?.hash ?? null, chave, JSON.stringify(m.permissions), quando);
      gravarDependencias(m);
      gravarPermissoes(m.id, permissoesPedidas(m));
      gravarConfianca(m.id, m.version, aberto.lido!);
      const acao = exame.acao === "atualizar" ? "atualizou" : exame.acao === "reinstalar" ? "reinstalou" : "instalou";
      const texto =
        exame.acao === "atualizar"
          ? `Atualizado da ${exame.versao_atual} para a ${m.version}`
          : `${exame.acao === "reinstalar" ? "Reinstalado" : "Instalado"} ${aberto.origem === "pasta" ? `da pasta ${caminho}` : `do arquivo ${"nome" in aberto.fonte ? aberto.fonte.nome : ""}`}`;
      registrar(m.id, acao, m.version, texto);
      if (exame.permissoes.some((p) => p.nova)) {
        registrar(m.id, "aprovou", m.version, `Permissões aprovadas: ${exame.permissoes.filter((p) => p.nova).map((p) => p.id).join(", ")}`);
      }
      if (aberto.origem === "arquivo") podar(m.id, m.version);
      subirRevisao();
    });
    if ("token" in fonte) descartar(fonte.token);
    await depoisDeMudar();
    return info(m.id)!;
  }

  let carregou = false;
  async function carregarSePreciso() {
    if (carregou) return;
    carregou = true;
    await obterNativos();
    await carregar();
  }

  function exigirInstalado(id: string): LinhaPacote {
    const l = linha(id);
    if (l) return l;
    const nativo = nativos?.agentes.some((p) => p.manifesto.id === id) || nativos?.skills.some((p) => p.manifesto.id === id) || id.startsWith(`${PUBLICADOR_NATIVO}.`);
    throw new ErroHub(nativo ? "Este pacote é nativo do hub: ele é protegido e não se desativa nem se remove." : `O pacote ${id} não está instalado.`);
  }

  /** Ativar, desativar, voltar à versão anterior, recarregar a pasta ou remover. */
  async function agir(id: string, acao: AcaoNoPacote, permissoes?: readonly string[], confiar?: boolean): Promise<InfoDePacote | undefined> {
    await carregarSePreciso();
    const l = exigirInstalado(id);
    switch (acao) {
      case "desativar": {
        if (l.estado === "desativado") return info(id);
        const problemas = await simular({ id });
        if (problemas.length) throw new ErroHub("Desativar quebraria outros pacotes", problemas);
        op.armazem.emLote(() => {
          db.prepare("UPDATE pacotes SET estado = 'desativado', atualizado_em = ? WHERE id = ?").run(agora(), id);
          registrar(id, "desativou", l.versao, "Desativado");
          subirRevisao();
        });
        break;
      }
      case "ativar": {
        const lido = lerInstalado(l);
        conferirConsentimento(id, permissoesPedidas(lido.manifesto), permissoes, lido, confiar);
        const problemas = await simular({ id, lido });
        if (problemas.length) throw new ErroHub("Não dá para ativar", problemas);
        op.armazem.emLote(() => {
          const novas = permissoesPedidas(lido.manifesto).filter((p) => !aprovadas(id).has(p));
          gravarPermissoes(id, permissoesPedidas(lido.manifesto));
          gravarConfianca(id, l.versao, lido);
          db.prepare("UPDATE pacotes SET estado = 'ativo', atualizado_em = ? WHERE id = ?").run(agora(), id);
          registrar(id, "ativou", l.versao, novas.length ? `Ativado, com as permissões aprovadas: ${novas.join(", ")}` : "Ativado");
          subirRevisao();
        });
        break;
      }
      case "recarregar": {
        if (l.origem !== "pasta") throw new ErroHub("Só pacotes instalados de uma pasta se recarregam. Para um .hubpkg, instale a versão nova.");
        const lido = lerInstalado(l);
        conferirConsentimento(id, permissoesPedidas(lido.manifesto), permissoes, lido, confiar);
        const problemas = await simular({ id, lido });
        if (problemas.length) throw new ErroHub("A pasta mudou e não fecha mais com a equipe", problemas);
        const m = lido.manifesto;
        op.armazem.emLote(() => {
          db.prepare("UPDATE pacotes SET nome = ?, versao = ?, estado = 'ativo', atualizado_em = ? WHERE id = ?").run(m.name, m.version, agora(), id);
          db.prepare(
            "INSERT OR REPLACE INTO pacote_versoes (pacote_id, versao, origem, caminho, hash, chave, permissoes, instalada_em) VALUES (?, ?, 'pasta', ?, NULL, NULL, ?, ?)",
          ).run(id, m.version, l.caminho, JSON.stringify(m.permissions), agora());
          gravarDependencias(m);
          gravarPermissoes(id, permissoesPedidas(m));
          gravarConfianca(id, m.version, lido);
          registrar(id, "recarregou", m.version, m.version === l.versao ? "Recarregado da pasta" : `Recarregado da pasta: versão ${l.versao} → ${m.version}`);
          subirRevisao();
        });
        break;
      }
      case "voltar": {
        if (l.origem !== "arquivo") throw new ErroHub("Pacotes de pasta não guardam versões: volte o conteúdo da pasta e use Recarregar.");
        const anterior = versaoAnterior(id, l.versao);
        if (!anterior) throw new ErroHub("Não há uma versão anterior guardada deste pacote.");
        const lido = lerInstalado({ id, origem: "arquivo", caminho: anterior.caminho });
        conferirConsentimento(id, permissoesPedidas(lido.manifesto), permissoes, lido, confiar);
        const problemas = l.estado === "ativo" ? await simular({ id, lido }) : [];
        if (problemas.length) throw new ErroHub(`Não dá para voltar à ${anterior.versao}`, problemas);
        op.armazem.emLote(() => {
          db.prepare("UPDATE pacotes SET versao = ?, caminho = ?, chave = COALESCE(?, chave), atualizado_em = ? WHERE id = ?").run(
            anterior.versao,
            anterior.caminho,
            anterior.chave,
            agora(),
            id,
          );
          gravarPermissoes(id, permissoesPedidas(lido.manifesto));
          gravarConfianca(id, anterior.versao, lido);
          registrar(id, "voltou", anterior.versao, `Voltou da ${l.versao} para a ${anterior.versao}`);
          subirRevisao();
        });
        break;
      }
      case "remover": {
        if (l.estado === "ativo") {
          const problemas = await simular({ id });
          if (problemas.length) throw new ErroHub("Remover quebraria outros pacotes", problemas);
        }
        // Etapa 13: as credenciais que a pessoa deu ao pacote saem do cofre junto.
        const credenciais = new Set([...credenciaisGuardadas(id), ...(lidos.get(id)?.lido?.codigo?.definicao.credenciais.map((c) => c.id) ?? [])]);
        op.armazem.emLote(() => {
          for (const tabela of ["pacotes", "pacote_versoes", "pacote_dependencias", "pacote_permissoes", "pacote_codigo"]) {
            db.prepare(`DELETE FROM ${tabela} WHERE ${tabela === "pacotes" ? "id" : "pacote_id"} = ?`).run(id);
          }
          registrar(id, "removeu", l.versao, "Removido. As tarefas, os resultados e o histórico ficaram.");
          subirRevisao();
        });
        for (const c of credenciais) {
          try {
            op.cofre?.apagar(chaveDaCredencial(id, c));
          } catch {
            // já não estava lá
          }
        }
        // Só os arquivos que o hub extraiu (e a pasta de dados do código). A pasta de
        // desenvolvimento é da pessoa: nunca se apaga.
        if (ID_SEGURO.test(id)) rmSync(join(pasta, id), { recursive: true, force: true });
        await depoisDeMudar();
        return undefined;
      }
    }
    await depoisDeMudar();
    return info(id);
  }

  /** A versão para onde "Voltar" leva: a mais nova abaixo da atual, guardada no disco. */
  function versaoAnterior(id: string, atual: string): LinhaVersao | undefined {
    const v = lerVersao(atual);
    if (!v) return undefined;
    return versoesDe(id)
      .filter((x) => x.origem === "arquivo" && comparar(lerVersao(x.versao)!, v) < 0 && existsSync(x.caminho))
      .sort((a, b) => comparar(lerVersao(b.versao)!, lerVersao(a.versao)!))[0];
  }

  function info(id: string): InfoDePacote | undefined {
    const l = linha(id);
    if (!l) return undefined;
    const estado = lidos.get(id);
    const m = estado?.lido?.manifesto;
    const dadas = aprovadas(id);
    const ativo = aceitos.has(id);
    const situacao: EstadoDoPacote =
      l.estado === "desativado"
        ? "desativado"
        : ativo
          ? "ativo"
          : (estado?.pendentes.length || estado?.confiar) && !estado.problemas.length
            ? "pendente"
            : "com_problema";
    const ag = estado?.lido?.agente?.agente;
    const dependentes = linhas()
      .filter((o) => o.id !== id && aceitos.has(o.id) && lidos.get(o.id)?.lido)
      .filter((o) => TIPOS_DE_DEPENDENCIA.some((t) => id in lidos.get(o.id)!.lido!.manifesto.dependencies[t]))
      .map((o) => o.id);
    const eventos = (
      db.prepare("SELECT em, acao, versao, texto FROM eventos_pacote WHERE pacote_id = ? ORDER BY id DESC LIMIT 10").all(id) as {
        em: string;
        acao: string;
        versao: string | null;
        texto: string;
      }[]
    ).map((e) => ({ em: e.em, acao: e.acao, versao: e.versao ?? undefined, texto: e.texto }));
    const cod = estado?.lido?.codigo;
    let codigo: InfoDePacote["codigo"];
    if (cod) {
      const resumo = resumoDoCodigo(cod);
      const guardadas = credenciaisGuardadas(id);
      const uso = cargosDe(id);
      codigo = {
        ...resumo,
        credenciais: resumo.credenciais.map((c) => ({ ...c, guardada: guardadas.has(c.id) })),
        confiado_em: codigoDe(id)?.confiado_em,
        cargos: uso.cargos,
        cargos_padrao: uso.padrao,
        problema: ativo ? op.problemasDoCodigo?.()[id] : undefined,
      };
    }
    return {
      id,
      nome: m?.name ?? l.nome,
      tipo: l.tipo,
      versao: l.versao,
      publicador: m ? { id: m.publisher.id, nome: m.publisher.name } : { id: l.publicador, nome: l.publicador },
      descricao: m?.description,
      origem: l.origem,
      pasta: l.origem === "pasta" ? l.caminho : undefined,
      estado: situacao,
      problemas: estado?.problemas ?? [],
      avisos: estado?.lido?.avisos ?? [],
      permissoes: m ? permissoesPedidas(m).map((p) => ({ ...textoDa(p), aprovada: dadas.has(p) })) : [...dadas].map((p) => ({ ...textoDa(p), aprovada: true })),
      pendentes: estado?.pendentes ?? [],
      versoes: versoesDe(id)
        .sort((a, b) => comparar(lerVersao(b.versao)!, lerVersao(a.versao)!))
        .map((v) => ({ versao: v.versao, instalada_em: v.instalada_em, atual: v.versao === l.versao })),
      anterior: l.origem === "arquivo" ? versaoAnterior(id, l.versao)?.versao : undefined,
      dependencias: m ? dependenciasDe(m, disponiveisAgora()) : [],
      dependentes,
      assinatura: l.chave ? { chave: l.chave } : undefined,
      agente: ag ? { cargo: ag.id, nome: ag.nome, personagem: ag.personagem.nome } : undefined,
      skill: estado?.lido?.skill ? { nome: estado.lido.skill.cabecalho.name } : undefined,
      codigo,
      instalado_em: l.instalado_em,
      atualizado_em: l.atualizado_em,
      eventos,
    };
  }

  /** Etapa 13: quais cargos recebem as ferramentas (null = o padrão). */
  async function definirUso(id: string, cargos: readonly string[] | null): Promise<InfoDePacote> {
    await carregarSePreciso();
    const l = exigirInstalado(id);
    if (!temCodigo(l.tipo)) throw new ErroHub("Só pacotes com código (tools e integrações) têm ferramentas para dar aos agentes.");
    if (!confiado(id)) throw new ErroHub("Ative o pacote primeiro (e confirme que confia nele).");
    const lista = cargos ? [...new Set(cargos)] : null;
    const fora = (lista ?? []).filter((c) => !op.catalogo.has(c));
    if (fora.length) throw new ErroHub(`Estes cargos não estão na equipe: ${fora.join(", ")}.`);
    const texto = !lista
      ? "Quem usa as ferramentas: o padrão (os agentes que dependem do pacote)"
      : lista.length
        ? `Quem usa as ferramentas: ${lista.map(nomeDoCargo).join(", ")}`
        : "Nenhum agente usa as ferramentas agora";
    op.armazem.emLote(() => {
      db.prepare("UPDATE pacote_codigo SET cargos = ? WHERE pacote_id = ?").run(lista ? JSON.stringify(lista) : null, id);
      // Marcar vários agentes em seguida vira um evento só (o último estado), não um por clique.
      const ultimo = db.prepare("SELECT id, acao, em FROM eventos_pacote WHERE pacote_id = ? ORDER BY id DESC LIMIT 1").get(id) as
        | { id: number; acao: string; em: string }
        | undefined;
      if (ultimo?.acao === "uso" && Date.parse(agora()) - Date.parse(ultimo.em) < 2 * 60_000) {
        db.prepare("UPDATE eventos_pacote SET em = ?, texto = ? WHERE id = ?").run(agora(), texto, ultimo.id);
      } else {
        registrar(id, "uso", l.versao, texto);
      }
      subirRevisao();
    });
    await depoisDeMudar();
    return info(id)!;
  }

  /** Etapa 13: guarda (ou apaga, com o valor vazio) uma credencial declarada, no cofre. */
  async function guardarCredencial(id: string, credencial: string, valor: string): Promise<InfoDePacote> {
    await carregarSePreciso();
    const l = exigirInstalado(id);
    const c = lidos.get(id)?.lido?.codigo?.definicao.credenciais.find((x) => x.id === credencial);
    if (!c) throw new ErroHub(`O pacote ${id} não declara a credencial "${credencial}".`);
    if (!op.cofre) throw new ErroHub("O cofre do hub não está disponível aqui.");
    if (!confiado(id)) throw new ErroHub("Ative o pacote primeiro (e confirme que confia nele).");
    const v = valor.trim();
    if (v.length > 4000) throw new ErroHub("Essa credencial é longa demais (até 4000 caracteres).");
    const guardadas = credenciaisGuardadas(id);
    if (v) {
      op.cofre.guardar(chaveDaCredencial(id, c.id), v);
      guardadas.add(c.id);
    } else {
      op.cofre.apagar(chaveDaCredencial(id, c.id));
      guardadas.delete(c.id);
    }
    op.armazem.emLote(() => {
      db.prepare("UPDATE pacote_codigo SET credenciais = ? WHERE pacote_id = ?").run(JSON.stringify([...guardadas]), id);
      registrar(id, "credencial", l.versao, v ? `Guardou "${c.rotulo}" no cofre` : `Apagou "${c.rotulo}" do cofre`);
      subirRevisao();
    });
    await depoisDeMudar();
    return info(id)!;
  }

  /** Etapa 13: os pacotes com código ativos, para o isolado.ts rodar. */
  function codigos(): PacoteDeCodigoAtivo[] {
    return linhas().flatMap((l) => {
      const c = lidos.get(l.id)?.lido?.codigo;
      if (!c || !aceitos.has(l.id)) return [];
      let real: string;
      try {
        real = realpathSync(l.caminho);
      } catch {
        return [];
      }
      return [{ id: l.id, nome: c.manifesto.name, versao: c.manifesto.version, pasta: real, definicao: c.definicao, cargos: cargosDe(l.id).cargos }];
    });
  }

  return {
    /** Lê os pacotes instalados e monta a equipe (no início do hub). */
    carregar: async () => {
      carregou = true;
      await carregar();
    },
    async listar(): Promise<{ pacotes: InfoDePacote[]; nativos: PacoteNativo[] }> {
      await carregarSePreciso();
      const nat = await obterNativos();
      return {
        pacotes: linhas().map((l) => info(l.id)!),
        nativos: [
          ...nat.agentes.map((p) => ({ id: p.manifesto.id, nome: p.manifesto.name, tipo: "agent" as const, versao: p.manifesto.version })),
          ...nat.skills.map((p) => ({ id: p.manifesto.id, nome: p.manifesto.name, tipo: "skill" as const, versao: p.manifesto.version })),
        ],
      };
    },
    /** Os arquivos dos pacotes que estão na equipe agora (o painel valida e monta igual). */
    async conteudo(): Promise<ConteudoDePacote[]> {
      await carregarSePreciso();
      return linhas()
        .filter((l) => aceitos.has(l.id) && (l.tipo === "agent" || l.tipo === "skill"))
        .map((l) => {
          const arquivos = arquivosDaPasta(realpathSync(l.caminho));
          const textos: Record<string, string> = {};
          for (const nome of arquivos.listar()) {
            if (!ARQUIVOS_DE_TEXTO.test(nome) || nome === ARQUIVO_DE_HASHES) continue;
            const t = arquivos.ler(nome);
            if (t !== undefined) textos[nome] = t;
          }
          return { id: l.id, tipo: l.tipo as ConteudoDePacote["tipo"], arquivos: textos };
        });
    },
    async examinar(fonte: Fonte): Promise<Exame> {
      await carregarSePreciso();
      return examinarAberto(abrir(fonte));
    },
    async receber(bytes: Uint8Array, nome: string): Promise<Exame> {
      await carregarSePreciso();
      return receber(bytes, nome);
    },
    descartar,
    instalar,
    agir,
    definirUso,
    guardarCredencial,
    codigos,
    info,
    revisao,
    /** No processo MCP (stdio): relê quando outro processo mudou os pacotes. */
    vigiar(intervalo = 5000) {
      let vista = revisao();
      const relogio = setInterval(() => {
        try {
          const agoraRev = revisao();
          if (agoraRev === vista) return;
          vista = agoraRev;
          void carregar().catch((erro) => console.error("Pacotes:", primeiraLinha(erro)));
        } catch {
          // banco ocupado: a próxima volta pega
        }
      }, intervalo);
      relogio.unref();
      return () => clearInterval(relogio);
    },
  };
}

export type Extensoes = ReturnType<typeof criarExtensoes>;
