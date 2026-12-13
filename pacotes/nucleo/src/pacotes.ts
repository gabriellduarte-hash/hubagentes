/**
 * Agentes como pacotes HPS (etapa 10, D34). Lê o manifesto e a definição de um pacote já
 * carregados (do disco, no hub; embutidos pelo bundler, no painel), valida com os contratos e
 * monta a equipe. Os nativos e os de fora passam pelo mesmo caminho; "nativo" só muda a regra
 * do publicador.
 */
import {
  type Arquetipo,
  type DefinicaoDeCodigo,
  type Manifesto,
  validarEquipe,
  validarManifesto,
  validarPacoteDeAgente,
  validarPacoteDeCodigo,
} from "@hubagentes/contratos";
import { parse } from "yaml";
import { type Catalogo, criarCatalogo } from "./catalogo";
import { ErroHub } from "./erros";
import { montarRegistroDeSkills, type PacoteDeSkill } from "./skills";

export interface ArquivosDoPacote {
  /** Texto de um arquivo do pacote (caminho relativo), ou undefined se não existir. */
  ler(caminho: string): string | undefined;
}

export interface PacoteDeAgente {
  manifesto: Manifesto;
  agente: Arquetipo;
  nativo: boolean;
  avisos: string[];
}

/** Valida e lê um pacote de agente. Lança ErroHub com cada problema numa linha. */
export function analisarPacoteDeAgente(arquivos: ArquivosDoPacote, origem: string, opcoes: { nativo: boolean }): PacoteDeAgente {
  const textoManifesto = arquivos.ler("manifest.json");
  if (textoManifesto === undefined) throw new ErroHub(`${origem}: falta o manifest.json`);
  let manifesto: unknown;
  try {
    manifesto = JSON.parse(textoManifesto);
  } catch (erro) {
    throw new ErroHub(`${origem}: o manifest.json não é um JSON válido`, [erro instanceof Error ? erro.message : String(erro)]);
  }
  const existe = (caminho: string) => arquivos.ler(caminho) !== undefined;
  const m = validarManifesto(manifesto, { ...opcoes, existe });
  if (!m.ok || !m.valor) throw new ErroHub(`${origem}: pacote inválido`, m.problemas);

  const caminho = m.valor.entrypoint.definition!;
  let definicao: unknown;
  try {
    definicao = parse(arquivos.ler(caminho) ?? "");
  } catch (erro) {
    throw new ErroHub(`${origem}: ${caminho} não pôde ser lido`, [erro instanceof Error ? erro.message : String(erro)]);
  }
  const r = validarPacoteDeAgente(manifesto, definicao, { ...opcoes, existe });
  if (!r.ok || !r.valor) throw new ErroHub(`${origem}: pacote inválido`, r.problemas);
  return { ...r.valor, nativo: opcoes.nativo, avisos: r.avisos };
}

/** Etapa 13: um pacote tool ou integration (o código roda fora do hub, num processo separado). */
export interface PacoteDeCodigo {
  manifesto: Manifesto;
  definicao: DefinicaoDeCodigo;
  nativo: boolean;
  avisos: string[];
}

/** Valida e lê um pacote com código. Não executa nada: quem roda é o hub, isolado. */
export function analisarPacoteDeCodigo(arquivos: ArquivosDoPacote, origem: string, opcoes: { nativo: boolean }): PacoteDeCodigo {
  const textoManifesto = arquivos.ler("manifest.json");
  if (textoManifesto === undefined) throw new ErroHub(`${origem}: falta o manifest.json`);
  let manifesto: unknown;
  try {
    manifesto = JSON.parse(textoManifesto);
  } catch (erro) {
    throw new ErroHub(`${origem}: o manifest.json não é um JSON válido`, [erro instanceof Error ? erro.message : String(erro)]);
  }
  const existe = (caminho: string) => arquivos.ler(caminho) !== undefined;
  const m = validarManifesto(manifesto, { ...opcoes, existe });
  if (!m.ok || !m.valor) throw new ErroHub(`${origem}: pacote inválido`, m.problemas);
  const caminho = m.valor.entrypoint.definition!;
  let definicao: unknown;
  try {
    definicao = parse(arquivos.ler(caminho) ?? "");
  } catch (erro) {
    throw new ErroHub(`${origem}: ${caminho} não pôde ser lido`, [erro instanceof Error ? erro.message : String(erro)]);
  }
  const r = validarPacoteDeCodigo(manifesto, definicao, { ...opcoes, existe });
  if (!r.ok || !r.valor) throw new ErroHub(`${origem}: pacote inválido`, r.problemas);
  return { ...r.valor, nativo: opcoes.nativo, avisos: r.avisos };
}

/**
 * A equipe a partir dos pacotes: confere que cada agente é único (papel, nome, capacidades) e,
 * com as skills (Etapa 11), que cada skill pedida está instalada numa versão que serve.
 */
export function montarEquipe(pacotes: readonly PacoteDeAgente[], skills?: readonly PacoteDeSkill[]): Catalogo {
  const r = validarEquipe(pacotes.map((p) => ({ pacote: p.manifesto.id, nativo: p.nativo, agente: p.agente })));
  if (!r.ok) throw new ErroHub("Há receitas repetidas entre os pacotes", r.problemas);
  const registro = skills
    ? montarRegistroDeSkills(
        skills,
        pacotes.map((p) => ({ cargo: p.agente.id, pacote: p.manifesto.id, skills: p.manifesto.dependencies.skills })),
      )
    : undefined;
  return criarCatalogo(
    pacotes.map((p) => p.agente),
    registro,
  );
}
