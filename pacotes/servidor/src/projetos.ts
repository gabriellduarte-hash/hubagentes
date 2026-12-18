/**
 * Projetos (Etapa 15, D54, D55): uma pasta do computador com uma pasta de conhecimento
 * (`.hubagentes/`) em Markdown. Aqui fica o que mexe no disco:
 *
 * - criar um projeto: autoriza a pasta para os agentes e cria os documentos que faltam (os que
 *   já existem ficam como estão: o projeto pode nascer de uma pasta que já tinha a `.hubagentes`);
 * - ler os documentos, sempre do disco (uma edição em outro programa aparece na hora);
 * - gravar sem apagar edição de fora: quem grava diz como o arquivo estava quando foi lido (o
 *   SHA-256); se mudou desde então, o hub não sobrescreve. Guarda uma cópia de conflito ao lado
 *   e avisa;
 * - as propostas dos agentes nos documentos oficiais, que a pessoa aceita ou descarta.
 */
import { createHash, randomUUID } from "node:crypto";
import { type Dirent, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative } from "node:path";
import {
  andamentoDoProjeto,
  arquivoDaDecisao,
  contextoDoProjeto,
  DOCUMENTOS_DO_PROJETO,
  documentoOficial,
  type DocumentoLido,
  entregasDoProjeto,
  ErroHub,
  lerPropriedades,
  modelosDoProjeto,
  montarDocumento,
  notaDoProjeto,
  PASTA_DE_CONHECIMENTO,
  PASTA_DE_DECISOES,
  type Projeto,
  type PropostaDoProjeto,
  type Tarefa,
  type TipoDeDocumento,
} from "@hubagentes/nucleo";
import type { Armazem, Retrato } from "./armazem";
import { curto, naPastaDeConhecimento } from "./caixa";
import type { Permissoes } from "./permissoes";

const LIMITE_DOCUMENTO = 512 * 1024;
const LIMITE_DOCUMENTOS = 300;
const MAXIMO_DE_PROPOSTAS = 50;

export const hashDe = (dados: string | Uint8Array) => createHash("sha256").update(dados).digest("hex");

export const pastaDeConhecimento = (p: Pick<Projeto, "pasta">) => join(p.pasta, PASTA_DE_CONHECIMENTO);

export { naPastaDeConhecimento };

/**
 * O arquivo absoluto de um documento ("PROJETO.md", "decisoes/x.md"), sem sair da
 * `.hubagentes/` (nada de "..", caminho absoluto ou outra extensão).
 */
export function caminhoDoDocumento(projeto: Pick<Projeto, "pasta">, documento: string): string {
  const rel = documento.trim().replace(/\\/g, "/");
  if (!rel || isAbsolute(rel) || /^[a-z]:/i.test(rel) || rel.split("/").some((p) => p === ".." || p === "")) {
    throw new ErroHub(`"${documento}" não é um documento da pasta de conhecimento.`);
  }
  if (extname(rel).toLowerCase() !== ".md") throw new ErroHub("Os documentos do projeto são arquivos .md.");
  const base = pastaDeConhecimento(projeto);
  const alvo = join(base, ...rel.split("/"));
  if (relative(base, alvo).startsWith("..")) throw new ErroHub(`"${documento}" fica fora da pasta de conhecimento.`);
  return alvo;
}

export interface DocumentoDoProjeto {
  /** Relativo à `.hubagentes/`, com "/": "PROJETO.md", "decisoes/2026-12-01-x.md". */
  caminho: string;
  /** O arquivo absoluto (para o visualizador abrir). */
  absoluto: string;
  titulo: string;
  tipo?: string | undefined;
  situacao?: string | undefined;
  tamanho: number;
  alterado_em: string;
  /** Uma cópia de conflito (o hub guardou ao lado porque o original tinha mudado). */
  conflito: boolean;
}

/** Os .md da `.hubagentes/` (e uma subpasta abaixo, como `decisoes/`), do disco. */
export function listarDocumentos(projeto: Pick<Projeto, "pasta">): DocumentoDoProjeto[] {
  const base = pastaDeConhecimento(projeto);
  const achados: DocumentoDoProjeto[] = [];
  const olhar = (pasta: string, prefixo: string, nivel: number) => {
    let itens: Dirent[];
    try {
      itens = readdirSync(pasta, { withFileTypes: true });
    } catch {
      return;
    }
    for (const item of itens) {
      if (achados.length >= LIMITE_DOCUMENTOS || item.name.startsWith(".")) continue;
      const absoluto = join(pasta, item.name);
      if (item.isDirectory()) {
        if (nivel < 1) olhar(absoluto, `${prefixo}${item.name}/`, nivel + 1);
        continue;
      }
      if (!item.isFile() || extname(item.name).toLowerCase() !== ".md") continue;
      try {
        const info = statSync(absoluto);
        const inicio = info.size <= LIMITE_DOCUMENTO ? readFileSync(absoluto, "utf8") : "";
        const { propriedades, corpo } = lerPropriedades(inicio);
        achados.push({
          caminho: `${prefixo}${item.name}`,
          absoluto,
          titulo: /^#\s+(.+)$/m.exec(corpo)?.[1]?.trim() ?? basename(item.name, ".md"),
          tipo: propriedades.tipo,
          situacao: propriedades.situacao,
          tamanho: info.size,
          alterado_em: info.mtime.toISOString(),
          conflito: /\.conflito-\d{8}-\d{6}\.md$/.test(item.name),
        });
      } catch {
        // sumiu no meio da leitura: fica de fora desta vez
      }
    }
  };
  olhar(base, "", 0);
  const ordem = [DOCUMENTOS_DO_PROJETO.projeto.arquivo, DOCUMENTOS_DO_PROJETO.estado.arquivo, DOCUMENTOS_DO_PROJETO.convencoes.arquivo];
  const peso = (c: string) => (ordem.includes(c as never) ? ordem.indexOf(c as never) : c.startsWith(`${PASTA_DE_DECISOES}/`) ? 10 : 5);
  return achados.sort((a, b) => peso(a.caminho) - peso(b.caminho) || (peso(a.caminho) === 10 ? (a.caminho < b.caminho ? 1 : -1) : a.caminho.localeCompare(b.caminho)));
}

/** O texto e o hash de um documento; undefined se não existe. */
export function lerDocumento(projeto: Pick<Projeto, "pasta">, documento: string): { conteudo: string; hash: string } | undefined {
  const caminho = caminhoDoDocumento(projeto, documento);
  if (!existsSync(caminho)) return undefined;
  if (statSync(caminho).size > LIMITE_DOCUMENTO) throw new ErroHub(`${documento} passa de 512 KB.`);
  const bytes = readFileSync(caminho);
  return { conteudo: bytes.toString("utf8"), hash: hashDe(bytes) };
}

/** Como cada documento está agora (o hash de cada um), para saber depois se mudou por fora. */
export function fotoDosDocumentos(projeto: Pick<Projeto, "pasta">): Record<string, string> {
  const foto: Record<string, string> = {};
  for (const d of listarDocumentos(projeto)) {
    try {
      foto[d.caminho] = hashDe(readFileSync(d.absoluto));
    } catch {
      // sumiu: fica sem hash (gravar vai tratar como novo)
    }
  }
  return foto;
}

const carimbo = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace("T", "-").slice(0, 15);

export interface Gravado {
  /** O arquivo gravado (o original, ou a cópia de conflito). */
  caminho: string;
  /** Mudou por fora desde a leitura: o conteúdo foi para esta cópia, e o original ficou como estava. */
  conflito?: string;
}

/**
 * Grava um documento sem apagar edição de fora. `base`: o hash de quando foi lido (null = não
 * existia). Se o arquivo de agora é outro, grava numa cópia de conflito ao lado e avisa.
 */
export function gravarDocumento(projeto: Pick<Projeto, "pasta">, documento: string, conteudo: string, base: string | null, agora = new Date()): Gravado {
  const caminho = caminhoDoDocumento(projeto, documento);
  const bytes = new TextEncoder().encode(conteudo);
  if (bytes.length > LIMITE_DOCUMENTO) throw new ErroHub(`${documento} passaria de 512 KB.`);
  const atual = existsSync(caminho) ? hashDe(readFileSync(caminho)) : null;
  mkdirSync(dirname(caminho), { recursive: true });
  const escrever = (alvo: string) => {
    const tmp = `${alvo}.${process.pid}.tmp`;
    writeFileSync(tmp, bytes);
    renameSync(tmp, alvo);
  };
  if (atual !== base && atual !== hashDe(bytes)) {
    const copia = caminho.replace(/\.md$/i, `.conflito-${carimbo(agora)}.md`);
    escrever(copia);
    return { caminho: copia, conflito: copia };
  }
  escrever(caminho);
  return { caminho };
}

// ─── o projeto ───

const lesmaId = (nome: string) =>
  nome
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/, "") || "projeto";

/**
 * Cria o projeto a partir de uma pasta: autoriza a pasta (com escrita; se já era projeto de
 * código, continua) e cria na `.hubagentes/` só os documentos que faltam.
 */
export function criarProjeto(armazem: Armazem, permissoes: Permissoes, pedido: { nome: string; pasta: string }, agora = new Date()): Projeto {
  const nome = pedido.nome.trim();
  if (!nome) throw new ErroHub("Dê um nome ao projeto.");
  if (nome.length > 80) throw new ErroHub("O nome do projeto passa de 80 caracteres.");
  const bruto = pedido.pasta.trim();
  if (!bruto) throw new ErroHub("Diga a pasta do projeto.");
  if (!(bruto === "~" || bruto.startsWith("~/") || bruto.startsWith("~\\") || isAbsolute(bruto))) {
    throw new ErroHub("Use o caminho completo da pasta, como ~/projetos/loja.");
  }
  const pasta = permissoes.resolver(bruto);
  if (!existsSync(pasta) || !statSync(pasta).isDirectory()) throw new ErroHub(`"${pedido.pasta}" não é uma pasta que existe.`);
  const ja = armazem.retrato().espaco.projetos.find((p) => p.pasta === pasta);
  if (ja) throw new ErroHub(`Essa pasta já é o projeto "${ja.nome}".`);
  // Autoriza antes de mexer no disco: a pasta proibida (cofre, credenciais) para aqui.
  const antes = permissoes.pastas().find((p) => p.caminho === pasta);
  permissoes.autorizar(pasta, true, antes?.codigo ?? false);
  const base = pastaDeConhecimento({ pasta });
  mkdirSync(base, { recursive: true });
  for (const m of modelosDoProjeto(nome, agora)) {
    const alvo = join(base, m.caminho);
    if (!existsSync(alvo)) writeFileSync(alvo, m.conteudo);
  }
  mkdirSync(join(base, PASTA_DE_DECISOES), { recursive: true });
  return armazem.alterarProjetos((r) => {
    const ids = new Set(r.espaco.projetos.map((p) => p.id));
    let id = lesmaId(nome);
    for (let i = 2; ids.has(id); i++) id = `${lesmaId(nome).slice(0, 36)}-${i}`;
    const projeto: Projeto = { id, nome, pasta, criado_em: agora.toISOString(), propostas: [] };
    return { projetos: [...r.espaco.projetos, projeto], resultado: projeto };
  });
}

export function acharProjeto(r: Pick<Retrato, "espaco">, id: string | undefined): Projeto | undefined {
  return id ? r.espaco.projetos.find((p) => p.id === id) : undefined;
}

export function renomearProjeto(armazem: Armazem, id: string, nome: string): Projeto {
  const limpo = nome.trim();
  if (!limpo) throw new ErroHub("Dê um nome ao projeto.");
  return armazem.alterarProjetos((r) => {
    const p = acharProjeto(r, id);
    if (!p) throw new ErroHub("Esse projeto não existe mais.");
    const novo = { ...p, nome: limpo.slice(0, 80) };
    return { projetos: r.espaco.projetos.map((x) => (x.id === id ? novo : x)), resultado: novo };
  });
}

/** Tira o projeto do hub. A pasta e os documentos ficam no computador; as tarefas ficam sem projeto. */
export function removerProjeto(armazem: Armazem, id: string): void {
  armazem.alterarProjetos((r) => (acharProjeto(r, id) ? { projetos: r.espaco.projetos.filter((p) => p.id !== id), resultado: undefined } : { resultado: undefined }));
  // As conversas da página dele não aparecem em lugar nenhum sem ele (Etapa 48).
  armazem.apagarConversasDoProjeto(id);
}

// ─── propostas ───

export function proporMudanca(
  armazem: Armazem,
  projetoId: string,
  proposta: Omit<PropostaDoProjeto, "id" | "em">,
  agora = new Date(),
): PropostaDoProjeto {
  return armazem.alterarProjetos((r) => {
    const p = acharProjeto(r, projetoId);
    if (!p) throw new ErroHub("O projeto desta tarefa não existe mais.");
    // Uma proposta nova no mesmo documento, da mesma tarefa, troca a anterior (o agente refez).
    const outras = p.propostas.filter((x) => !(x.documento === proposta.documento && x.tarefa_id === proposta.tarefa_id && x.autor === proposta.autor));
    if (outras.length >= MAXIMO_DE_PROPOSTAS) throw new ErroHub("O projeto já tem 50 propostas esperando a pessoa: espere ela decidir.");
    const nova: PropostaDoProjeto = { ...proposta, id: randomUUID(), em: agora.toISOString() };
    return { projetos: r.espaco.projetos.map((x) => (x.id === projetoId ? { ...x, propostas: [...outras, nova] } : x)), resultado: nova };
  });
}

export type Decidida = { aceita: false } | ({ aceita: true } & Gravado);

/** Aceitar grava (sem apagar edição de fora); descartar só tira da lista. */
export function decidirProposta(armazem: Armazem, projetoId: string, propostaId: string, aceitar: boolean, agora = new Date()): Decidida {
  return armazem.alterarProjetos<Decidida>((r) => {
    const p = acharProjeto(r, projetoId);
    const proposta = p?.propostas.find((x) => x.id === propostaId);
    if (!p || !proposta) throw new ErroHub("Essa proposta já foi decidida.");
    const projetos = r.espaco.projetos.map((x) => (x.id === projetoId ? { ...x, propostas: x.propostas.filter((y) => y.id !== propostaId) } : x));
    if (!aceitar) return { projetos, resultado: { aceita: false } };
    const gravado = gravarDocumento(p, proposta.documento, proposta.conteudo, proposta.base, agora);
    return { projetos, resultado: { aceita: true, ...gravado } };
  });
}

// ─── o que a etapa de um agente recebe ───

export interface ProjetoDaEtapa {
  projeto: Projeto;
  /** A nota para as instruções (a visão geral, o estado, as convenções e as decisões). */
  nota: string;
  /** Como os documentos estavam quando a etapa começou: a base para gravar sem apagar edição de fora. */
  foto: Record<string, string>;
}

/** O projeto da tarefa, lido do disco agora. Sem projeto (ou com a pasta sumida), undefined. */
/** Os documentos da pasta de conhecimento, lidos do disco, e o SHA-256 de cada um (a foto). */
function lerDocumentos(projeto: Projeto): { documentos: DocumentoLido[]; foto: Record<string, string> } {
  const documentos: DocumentoLido[] = [];
  const foto: Record<string, string> = {};
  for (const d of listarDocumentos(projeto)) {
    if (d.conflito) continue;
    try {
      const bytes = readFileSync(d.absoluto);
      foto[d.caminho] = hashDe(bytes);
      if (d.tamanho <= LIMITE_DOCUMENTO) documentos.push({ caminho: d.caminho, conteudo: bytes.toString("utf8") });
    } catch {
      // sumiu no meio: fica de fora
    }
  }
  return { documentos, foto };
}

export function projetoDaEtapa(r: Pick<Retrato, "espaco">, tarefa: Pick<Tarefa, "projeto">, comFerramenta: boolean, casa?: string): ProjetoDaEtapa | undefined {
  const projeto = acharProjeto(r, tarefa.projeto);
  if (!projeto || !existsSync(projeto.pasta)) return undefined;
  const { documentos, foto } = lerDocumentos(projeto);
  return { projeto, foto, nota: notaDoProjeto({ nome: projeto.nome, pasta: curto(projeto.pasta, casa), documentos, comFerramenta }) };
}

/**
 * Etapa 48: o contexto da conversa na página do projeto: a pasta de conhecimento (se a pasta ainda
 * existe), as tarefas e as últimas entregas. Sem o projeto, undefined.
 */
export function contextoDaConversaNoProjeto(r: Pick<Retrato, "espaco" | "vidas">, projetoId: string, casa?: string): { projeto: Projeto; contexto: string } | undefined {
  const projeto = acharProjeto(r, projetoId);
  if (!projeto) return undefined;
  const { documentos } = existsSync(projeto.pasta) ? lerDocumentos(projeto) : { documentos: [] };
  const contexto = contextoDoProjeto({
    nome: projeto.nome,
    pasta: curto(projeto.pasta, casa),
    documentos,
    andamento: andamentoDoProjeto(r.espaco.tarefas, r.vidas, projeto.id),
    entregas: entregasDoProjeto(r.espaco.tarefas, r.vidas, projeto.id),
  });
  return { projeto, contexto };
}

export interface ResultadoNoProjeto {
  paraModelo: string;
  resumo: string;
  caminho: string;
  /** O que a conversa registra: proposta feita, estado gravado, ou conflito. */
  proposta?: PropostaDoProjeto;
  conflito?: string;
}

/** A ferramenta atualizar_projeto: o estado grava na hora; o resto vira proposta. */
export function atualizarProjeto(
  armazem: Armazem,
  etapa: { projeto: Projeto; foto: Record<string, string>; tarefaId: string; autor: string },
  args: { documento: TipoDeDocumento; conteudo: string; titulo?: string | undefined; motivo?: string | undefined },
  agora = new Date(),
): ResultadoNoProjeto {
  const projeto = acharProjeto(armazem.retrato(), etapa.projeto.id) ?? etapa.projeto;
  const existentes = listarDocumentos(projeto).map((d) => d.caminho);
  const documento =
    args.documento === "decisao"
      ? arquivoDaDecisao(args.titulo ?? "", agora, existentes)
      : DOCUMENTOS_DO_PROJETO[args.documento].arquivo;
  const atual = args.documento === "decisao" ? undefined : lerDocumento(projeto, documento);
  const conteudo = montarDocumento(args.documento, projeto.nome, args.conteudo, agora, atual?.conteudo, args.titulo);
  // A base é como a etapa viu o arquivo ao começar (null: não existia). Arquivo que apareceu depois conta como mudança de fora.
  const base = etapa.foto[documento] ?? null;
  const mostrar = `${PASTA_DE_CONHECIMENTO}/${documento}`;

  if (!documentoOficial(documento)) {
    const gravado = gravarDocumento(projeto, documento, conteudo, base, agora);
    if (gravado.conflito) {
      return {
        caminho: gravado.caminho,
        conflito: gravado.conflito,
        paraModelo: `${mostrar} mudou fora do hub desde o começo desta etapa: para não apagar essa edição, o seu texto foi salvo em ${basename(gravado.conflito)}, ao lado. A pessoa vai juntar os dois. Siga com o trabalho.`,
        resumo: `${mostrar} tinha mudado por fora: o texto novo ficou em ${basename(gravado.conflito)}`,
      };
    }
    etapa.foto[documento] = hashDe(conteudo);
    return { caminho: gravado.caminho, paraModelo: `${mostrar} atualizado.`, resumo: `Atualizou ${mostrar}` };
  }

  const proposta = proporMudanca(
    armazem,
    projeto.id,
    { documento, conteudo, motivo: (args.motivo ?? "").trim(), autor: etapa.autor, tarefa_id: etapa.tarefaId, base },
    agora,
  );
  return {
    caminho: caminhoDoDocumento(projeto, documento),
    proposta,
    paraModelo: `Proposta registrada para ${mostrar}: a pessoa aceita ou descarta na página do projeto. Não repita a proposta; siga com o trabalho e diga na entrega o que propôs.`,
    resumo: `Propôs ${args.documento === "decisao" ? `a decisão "${(args.titulo ?? "").trim() || "sem título"}"` : `uma mudança em ${mostrar}`}`,
  };
}
